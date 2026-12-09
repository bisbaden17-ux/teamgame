# 우리반 팀게임

교실용 팀 미니게임 웹앱입니다. 진행자 화면(큰 화면)과 학생 휴대폰 화면(QR 접속)으로 나뉩니다.

- 진행자: `index.html` — 방 만들기, QR 표시, 게임 진행, 점수 집계
- 학생: `play.html?room=방번호` — 카드 뒤집어 팀 정하기, 게임 참여

게임: 팀별 핀볼 → 팀 연타 레이스 → 10초 멈추기 → 구구단 릴레이 → 1~16 순서대로 누르기

데이터는 Firebase Realtime Database(`js/firebase-config.js`)에 저장됩니다. 보안 규칙 예시는 `database.rules.json`.
