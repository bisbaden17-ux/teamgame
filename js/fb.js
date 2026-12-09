// Firebase SDK 불러오기 (테스트할 때는 이 파일만 바꿔 끼웁니다)
export { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
export {
  getDatabase, ref, set, update, get, onValue, remove, runTransaction,
  serverTimestamp, onDisconnect
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
