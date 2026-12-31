"""The real MmSql.java for the tests: the queries, and the statements for a list of changes."""

import atexit
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CP = "/usr/share/java/com.android.json.jar"
OUT = tempfile.mkdtemp()
atexit.register(shutil.rmtree, OUT, True)
subprocess.run(["javac", "-nowarn", "-encoding", "utf-8", "-cp", CP, "-d", OUT,
                str(ROOT / "src/by/finance/app/MmSql.java"), str(ROOT / "tests/jvm/by/finance/app/MmSqlAccess.java"),
                str(ROOT / "tests/jvm/MmSqlRun.java")], check=True)


def run(args=(), text=""):
    return subprocess.run(["java", "-Dfile.encoding=UTF-8", "-cp", f"{OUT}:{CP}", "MmSqlRun", *args], input=text,
                          capture_output=True, text=True, encoding="utf-8", check=True).stdout


def queries():
    return json.loads(run(["queries"]))


def statements(ops):
    return json.loads(run(text=json.dumps(ops)))
