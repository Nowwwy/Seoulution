"""Start the Seoulution server.

    python run.py              Seoul public transit network (optional Kakao and ODsay keys)
    python run.py --mock       sample data, no keys
    python run.py --lan        listen on the local network so a phone on the same Wi-Fi can open it
"""
import argparse
import os
import socket

import uvicorn

parser = argparse.ArgumentParser()
parser.add_argument('--mock', action='store_true', help='use sample data, no API keys')
parser.add_argument('--lan', action='store_true', help='listen on all interfaces')
parser.add_argument('--port', type=int, default=int(os.environ.get('PORT', 8000)))
parser.add_argument('--reload', action='store_true')
args = parser.parse_args()

if args.mock:
    os.environ['SEOULUTION_MOCK'] = '1'
host = '0.0.0.0' if args.lan else '127.0.0.1'
if args.lan:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.connect(('10.255.255.255', 1))
            print(f'Phone on the same network: http://{probe.getsockname()[0]}:{args.port}')
    except OSError:
        pass
    print('Phone GPS requires a trusted HTTPS connection. On Wi-Fi HTTP, use the test-location picker to simulate movement.')
uvicorn.run('app.main:app', host=host, port=args.port, reload=args.reload,
            app_dir=os.path.dirname(os.path.abspath(__file__)))
