"""해봤음청년 experience 앱의 URL 모음.

기존 README의 'Django 앱 하나, experience/urls.py 한 곳에서 URL 관리' 규칙 유지.
다른 팀원이 기능을 추가할 때도 이 파일에 URL을 이어서 등록합니다.
"""

from django.urls import path
from django.views.generic import RedirectView
from experience.views import home, office_mail, office_rpg

app_name = "experience"

urlpatterns = [
    # 첫 접속(http://127.0.0.1:8000/)은 시작 화면으로 보냅니다.
    path("", RedirectView.as_view(pattern_name="experience:home", permanent=False), name="root"),
    # 시작 화면: http://127.0.0.1:8000/home/  ('게임 시작' → 게임 페이지)
    path("home/", home.home, name="home"),
    # 게임 페이지: http://127.0.0.1:8000/office/
    path("office/", office_rpg.office_page, name="office_page"),
    # 게임 API: 화면 JS가 서버로 현재 상태 조회·행동 기록을 요청할 때 이용
    path("office/api/state/", office_rpg.office_state, name="office_state"),
    path("office/api/action/", office_rpg.office_action, name="office_action"),
    # 새 메일 UI 전용. 기존 state/action API의 입력·출력은 바꾸지 않습니다.
    path("office/api/mail/state/", office_mail.mail_state, name="mail_state"),
    path("office/api/mail/action/", office_mail.mail_action, name="mail_action"),
]
