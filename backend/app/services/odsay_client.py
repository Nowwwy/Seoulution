"""ODsay API 어댑터. 원본 응답은 호출자에게만 메모리로 넘기며 저장·로그·외부 전송하지 않는다.

- 허용 엔드포인트만 호출한다(임의 URL 불가).
- 타임아웃 15초, 네트워크 오류·5xx에 최대 2회 재시도, Retry-After 존중.
- 429·인증 오류·업무 오류는 자동 재시도하지 않는다.
- 동일 요청이 동시에 들어오면 하나의 호출 결과를 공유한다.
- 자체 호출량·예산 제한은 두지 않는다. 호출 횟수만 관측용으로 센다.
"""

from __future__ import annotations

import asyncio
import email.utils
import time
from urllib.parse import unquote
from collections import Counter
from typing import Any, Awaitable, Callable

import httpx

from .errors import ApiError

BASE_URL = "https://api.odsay.com/v1/api/"
ALLOWED_ENDPOINTS = frozenset({"searchPubTransPathT", "loadLane", "searchStation", "searchWalkPathV2"})
PROVIDER = "ODSAY"
MAX_RETRY_AFTER_SECONDS = 10.0  # 이보다 길게 기다리라고 하면 기다리지 않고 사용자에게 안내한다


def _retry_after_seconds(value: str | None) -> float | None:
    if not value:
        return None
    try:
        return max(0.0, float(value))
    except ValueError:
        pass
    try:
        when = email.utils.parsedate_to_datetime(value)
    except (TypeError, ValueError):
        return None
    return max(0.0, when.timestamp() - time.time())


def _business_error(data: Any) -> dict | None:
    if not isinstance(data, dict) or "error" not in data:
        return None
    err = data["error"]
    if isinstance(err, list):
        err = err[0] if err else {}
    if not isinstance(err, dict):
        return {"code": None, "message": ""}
    return {"code": str(err.get("code")) if err.get("code") is not None else None,
            "message": str(err.get("message") or err.get("msg") or "")}


def _raise_for_business_error(err: dict) -> None:
    message = err["message"]
    code = err["code"]
    if "ApiKeyAuthFailed" in message:
        raise ApiError("PROVIDER_AUTH_FAILED", "경로 공급자 인증에 실패했습니다. 서버의 ODsay 키·플랫폼·IP 설정을 확인하세요.",
                       status=502, provider=PROVIDER)
    if code in ("-98", "-99") or (code is not None and code.lstrip("-").isdigit() and int(code) in (3, 4, 5, 6)):
        # 공식 문서상 검색 결과 없음/출도착지 관련 코드 계열. 세부 의미는 단정하지 않는다.
        raise ApiError("NO_ROUTE", "대중교통 경로를 찾지 못했습니다. 출발지와 목적지가 너무 가깝거나 대중교통이 없는 구간일 수 있습니다.",
                       status=404, provider=PROVIDER)
    if "limit" in message.lower() or "quota" in message.lower():
        raise ApiError("QUOTA_EXCEEDED", "경로 공급자의 호출 한도에 도달했습니다. 잠시 후 다시 시도하세요.",
                       status=429, retryable=True, provider=PROVIDER)
    raise ApiError("UPSTREAM_ERROR", "경로 공급자가 오류를 반환했습니다.", status=502, provider=PROVIDER)


class OdsayClient:
    def __init__(self, api_key: str | None, *, timeout: float = 15, max_retries: int = 2,
                 transport: httpx.AsyncBaseTransport | None = None,
                 force_ipv4: bool = True,
                 sleep: Callable[[float], Awaitable[None]] = asyncio.sleep):
        self._api_key = unquote(api_key) if api_key else None
        self._timeout = timeout
        self._max_retries = max(0, min(max_retries, 2))
        self._transport = transport
        # ODsay 서버 키는 등록된 IP에서만 동작한다. IPv4만 등록한 경우 IPv6로 나가면 인증 실패가 나므로
        # 등록한 IP 계열로 연결한다(제한 우회가 아니라 등록 주소 사용).
        self._force_ipv4 = force_ipv4
        self._sleep = sleep
        self._in_flight: dict[tuple, asyncio.Future] = {}
        self.call_counts: Counter[str] = Counter()  # 관측용: 엔드포인트별 실제 HTTP 호출 수

    def __repr__(self) -> str:
        return f"OdsayClient(configured={bool(self._api_key)})"

    async def get(self, endpoint: str, params: dict[str, Any]) -> dict:
        if endpoint not in ALLOWED_ENDPOINTS:
            raise ApiError("INVALID_INPUT", "허용되지 않은 공급자 기능입니다.", status=400, provider=PROVIDER)
        if not self._api_key:
            raise ApiError("PROVIDER_NOT_CONFIGURED", "서버에 ODsay 키가 설정되지 않았습니다.", status=503, provider=PROVIDER)
        key = (endpoint, tuple(sorted((k, str(v)) for k, v in params.items())))
        pending = self._in_flight.get(key)
        if pending is not None:
            return await asyncio.shield(pending)
        future: asyncio.Future = asyncio.get_running_loop().create_future()
        self._in_flight[key] = future
        try:
            result = await self._request(endpoint, params)
        except BaseException as error:
            future.set_exception(error)
            future.exception()  # 공유 대기자가 없을 때 경고 방지
            raise
        else:
            future.set_result(result)
            return result
        finally:
            self._in_flight.pop(key, None)

    def _make_transport(self) -> httpx.AsyncBaseTransport | None:
        if self._transport is not None:
            return self._transport
        if self._force_ipv4:
            return httpx.AsyncHTTPTransport(local_address="0.0.0.0")
        return None

    async def _request(self, endpoint: str, params: dict[str, Any]) -> dict:
        query = {**params, "apiKey": self._api_key}
        attempt = 0
        async with httpx.AsyncClient(base_url=BASE_URL, timeout=self._timeout, transport=self._make_transport()) as client:
            while True:
                self.call_counts[endpoint] += 1
                try:
                    response = await client.get(endpoint, params=query, headers={"Accept": "application/json"})
                except (httpx.TimeoutException, httpx.TransportError):
                    # 예외 메시지에는 URL(키 포함)이 들어갈 수 있으므로 버린다.
                    if attempt < self._max_retries:
                        attempt += 1
                        await self._sleep(0.5 * attempt)
                        continue
                    raise ApiError("UPSTREAM_UNAVAILABLE", "경로 공급자에 연결하지 못했습니다. 잠시 후 다시 시도하세요.",
                                   status=503, retryable=True, provider=PROVIDER) from None

                if response.status_code == 429:
                    wait = _retry_after_seconds(response.headers.get("Retry-After"))
                    raise ApiError("QUOTA_EXCEEDED", "경로 공급자의 호출 한도에 도달했습니다. 잠시 후 다시 시도하세요.",
                                   status=429, retryable=True, provider=PROVIDER, retry_after=wait)
                if response.status_code in (401, 403):
                    raise ApiError("PROVIDER_AUTH_FAILED", "경로 공급자 인증에 실패했습니다. 서버의 ODsay 키·플랫폼·IP 설정을 확인하세요.",
                                   status=502, provider=PROVIDER)
                if response.status_code >= 500:
                    wait = _retry_after_seconds(response.headers.get("Retry-After"))
                    if attempt < self._max_retries and (wait is None or wait <= MAX_RETRY_AFTER_SECONDS):
                        attempt += 1
                        await self._sleep(wait if wait is not None else 0.5 * attempt)
                        continue
                    raise ApiError("UPSTREAM_UNAVAILABLE", "경로 공급자가 일시적으로 응답하지 않습니다. 잠시 후 다시 시도하세요.",
                                   status=503, retryable=True, provider=PROVIDER, retry_after=wait)
                if response.status_code != 200:
                    raise ApiError("UPSTREAM_ERROR", "경로 공급자가 예상하지 못한 응답을 보냈습니다.", status=502, provider=PROVIDER)

                try:
                    data = response.json()
                except ValueError:
                    raise ApiError("UPSTREAM_ERROR", "경로 공급자 응답을 해석하지 못했습니다.", status=502, provider=PROVIDER) from None
                err = _business_error(data)
                if err is not None:
                    _raise_for_business_error(err)  # HTTP 200이어도 본문 오류는 실패로 처리
                if not isinstance(data, dict) or not isinstance(data.get("result"), dict):
                    raise ApiError("UPSTREAM_ERROR", "경로 공급자 응답 형식이 예상과 다릅니다.", status=502, provider=PROVIDER)
                return data
