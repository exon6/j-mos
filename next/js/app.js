// 시험 주소로 온 사람을 기본 주소의 같은 화면으로 보낸다
location.replace(`${location.pathname.replace(/next\/.*$/, "")}${location.hash}`);
