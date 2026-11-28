from app.main import app


def test_static_locations_does_not_advertise_database_failure():
    assert "503" not in app.openapi()["paths"]["/api/v1/locations"]["get"]["responses"]
