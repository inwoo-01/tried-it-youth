"""초기 설정 확인 테스트. 공용 설정(템플릿·static·URL)이 깨지면 실패한다."""

import pytest
from django.contrib.staticfiles import finders
from django.template.loader import render_to_string


def test_base_template_loads_bootstrap_and_static():
    html = render_to_string("base.html")
    assert "bootstrap@5.3.3" in html
    assert "/static/css/base.css" in html
    assert "/static/js/api.js" in html


def test_static_files_exist():
    assert finders.find("css/base.css")
    assert finders.find("js/api.js")


@pytest.mark.django_db
def test_admin_login_page_opens(client):
    response = client.get("/admin/login/")
    assert response.status_code == 200
