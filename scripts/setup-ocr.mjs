import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
const candidates=process.env.OCR_PYTHON?[process.env.OCR_PYTHON]:process.platform==='win32'?['python','python3']:['python3.12','python3.11','python3'];
const python=candidates.find(command=>spawnSync(command,['-c','import sys;sys.exit(0 if sys.version_info >= (3,11) else 1)'],{stdio:'ignore'}).status===0);
if(!python){console.error('Python 3.11+ is required for camera OCR.');process.exit(1);}
const executable=process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python';
if(!existsSync(executable) && spawnSync(python,['-m','venv','.venv'],{stdio:'inherit'}).status!==0) process.exit(1);
process.exit(spawnSync(executable,['-m','pip','install','-r','server/ocr-requirements-lock.txt'],{stdio:'inherit'}).status || 0);
