개발 원본은 `/home/arthur/Code/oh-my-pi-extensions/`이다. 서브모듈 경로는 `.gitmodules`를 따른다. `~/.pi/agent/git/github.com/zmfkzj/oh-my-pi-extensions/`는 읽기 전용 설치본이다.

서브모듈 변경은 개발 원본에서 검사 후 커밋·푸시하고, 이어서 상위 저장소에서 해당 포인터를 갱신해 커밋·푸시한다. 원격 반영 후 `pi update --extensions`로 설치본을 갱신한다. 이 순서는 작업에 주어진 Git 권한을 넓히지 않는다.
