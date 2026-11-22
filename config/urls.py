from django.contrib import admin
from django.templatetags.static import static
from django.urls import include, path
from django.views.generic import RedirectView

urlpatterns = [
    path("admin/", admin.site.urls),
    # 브라우저·검색 로봇이 페이지 안내 없이 바로 찾는 /favicon.ico를 PNG 파비콘으로 보냅니다(404 방지).
    path("favicon.ico", RedirectView.as_view(url=static("favicon-32.png"), permanent=True)),
    path("", include("experience.urls")),
]
