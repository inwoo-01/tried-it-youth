"""파비콘: 모든 화면이 '해' 픽셀 아이콘을 연결하고, /favicon.ico 요청도 404가 나지 않는지 검증합니다."""

import pytest
from django.conf import settings
from django.urls import reverse

pytestmark = pytest.mark.django_db


@pytest.mark.parametrize("name", ["experience:home", "experience:office_page"])
def test_pages_link_pixel_favicon(client, name):
    html = client.get(reverse(name)).content.decode()
    assert 'rel="icon" href="/static/favicon.svg"' in html
    assert 'href="/static/favicon-32.png"' in html
    assert 'rel="apple-touch-icon" href="/static/apple-touch-icon.png"' in html


def test_favicon_ico_redirects_to_png(client):
    response = client.get("/favicon.ico")
    assert response.status_code == 301
    assert response["Location"] == "/static/favicon-32.png"


@pytest.mark.parametrize("filename", ["favicon.svg", "favicon-32.png", "apple-touch-icon.png"])
def test_favicon_files_exist(filename):
    assert (settings.BASE_DIR / "static" / filename).is_file()
