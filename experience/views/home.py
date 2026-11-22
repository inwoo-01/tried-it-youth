"""시작 화면(View). /home/에서 보여주고, '게임 시작'으로 게임 화면(/office/)에 들어갑니다."""

from django.shortcuts import render
from django.views.decorators.http import require_GET


@require_GET
def home(request):
    return render(request, "experience/home.html")
