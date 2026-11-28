import ast
from pathlib import Path

from app.main import app


def test_literal_domain_errors_have_documented_http_status():
    root = Path(__file__).resolve().parents[2] / "app"
    expected = {}
    for path in root.rglob("*.py"):
        for node in ast.walk(ast.parse(path.read_text())):
            if not (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Name)
                and node.func.id == "SimulationError"
                and isinstance(node.args[0], ast.Constant)
            ):
                continue
            expected[node.args[0].value] = next(
                (arg.value.value for arg in node.keywords if arg.arg == "status"), 409
            )
    assert expected == app.openapi().get("x-simulation-errors", {})
