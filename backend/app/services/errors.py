"""공통 오류 형식 {code, message, retryable, provider}. 키·URL·스택 트레이스는 담지 않는다."""

from __future__ import annotations


class ApiError(Exception):
    def __init__(self, code: str, message: str, *, status: int, retryable: bool = False,
                 provider: str | None = None, retry_after: float | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.retryable = retryable
        self.provider = provider
        self.retry_after = retry_after

    def body(self) -> dict:
        body = {"code": self.code, "message": self.message, "retryable": self.retryable, "provider": self.provider}
        if self.retry_after is not None:
            body["retryAfterSeconds"] = self.retry_after
        return body
