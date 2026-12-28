// 군위고등학교 자료실 - Google Apps Script 웹앱
// 파일은 드라이브 폴더에 저장하고, 시트에는 목록과 링크만 기록해요.

// 1) 자료 목록을 기록할 스프레드시트 ID
const SHEET_ID = '1MEv2IvZajtlL0gBwKPxoC09cMnjnAFm8YUNeboAk-3M';

// 2) 파일을 저장할 구글 드라이브 폴더 ID
//    폴더 주소가 https://drive.google.com/drive/folders/AAAA 라면 AAAA 부분이에요.
const FOLDER_ID = '여기에_드라이브_폴더_ID를_넣어_주세요';

// 3) 목록을 기록할 탭 이름. 없으면 자동으로 만들고 첫 줄에 열 이름을 넣어요.
//    (기존 탭의 내용은 건드리지 않아요.)
const SHEET_NAME = '자료목록';

const HEADERS = ['번호', '제목', '학년', '과목', '올린 사람', '올린 날짜', '파일명', '파일 링크'];
const GRADES = ['1학년', '2학년', '3학년', '공통'];
const MAX_BYTES = 200 * 1024 * 1024;        // 파일 하나의 최대 크기 (200MB)
const CHUNK_BYTES = 5 * 1024 * 1024;        // 큰 파일은 5MB씩 나눠서 받아요. (256KB의 배수여야 해요)
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true';

// 코드를 바꾼 뒤에는 한 번 직접 실행해서 권한을 승인하고 연결을 확인해 주세요.
function setup() {
  const sheet = getSheet_();
  const folder = DriveApp.getFolderById(FOLDER_ID);
  const res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/about?fields=user', {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true,
  });
  Logger.log('시트 연결 완료: ' + sheet.getParent().getName());
  Logger.log('폴더 연결 완료: ' + folder.getName());
  Logger.log(res.getResponseCode() === 200
    ? '큰 파일 올리기 준비 완료'
    : '큰 파일 올리기 준비 실패: ' + res.getContentText().slice(0, 300));
}

function doGet() {
  try {
    return json_({ ok: true, items: list_() });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.action === 'start') return json_(startUpload_(body));
    if (body.action === 'chunk') return json_(uploadChunk_(body));
    return json_(uploadWhole_(body));
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function readInfo_(body) {
  const info = {
    title: clean_(body.title, 100),
    grade: clean_(body.grade, 10),
    subject: clean_(body.subject, 20),
    uploader: clean_(body.uploader, 20) || '익명',
    fileName: clean_(body.fileName, 150).replace(/[\\/]/g, '_'),
    mimeType: clean_(body.mimeType, 100),
  };
  if (!/^[\w.+-]+\/[\w.+-]+$/.test(info.mimeType)) info.mimeType = 'application/octet-stream';
  if (!info.title) throw new Error('제목을 입력해 주세요.');
  if (GRADES.indexOf(info.grade) === -1) throw new Error('학년을 선택해 주세요.');
  if (!info.subject) throw new Error('과목을 선택해 주세요.');
  if (!info.fileName) throw new Error('파일을 선택해 주세요.');
  return info;
}

// 1단계: 드라이브에 올릴 자리를 만들고 올리기 번호를 돌려줘요.
function startUpload_(body) {
  const info = readInfo_(body);
  info.size = Number(body.size);
  if (!(info.size > 0)) throw new Error('빈 파일은 올릴 수 없어요.');
  if (info.size > MAX_BYTES) throw new Error('파일이 너무 커요. 200MB 이하로 올려 주세요.');

  const res = UrlFetchApp.fetch(UPLOAD_API, {
    method: 'post',
    contentType: 'application/json; charset=UTF-8',
    headers: {
      Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
      'X-Upload-Content-Type': info.mimeType,
      'X-Upload-Content-Length': String(info.size),
    },
    payload: JSON.stringify({ name: info.fileName, parents: [FOLDER_ID], mimeType: info.mimeType }),
    muteHttpExceptions: true,
  });
  const headers = res.getHeaders();
  info.url = headers['Location'] || headers['location'];
  if (res.getResponseCode() !== 200 || !info.url) {
    throw new Error('드라이브에 올릴 준비를 하지 못했어요. (' + res.getResponseCode() + ') ' + res.getContentText().slice(0, 200));
  }
  const id = Utilities.getUuid();
  CacheService.getScriptCache().put('up_' + id, JSON.stringify(info), 21600);
  return { ok: true, id: id, chunkSize: CHUNK_BYTES };
}

// 2단계: 파일 조각을 받아 드라이브로 넘기고, 마지막 조각이면 시트에 기록해요.
function uploadChunk_(body) {
  const cache = CacheService.getScriptCache();
  const key = 'up_' + clean_(body.id, 60);
  const saved = cache.get(key);
  if (!saved) throw new Error('올리기 시간이 지났어요. 처음부터 다시 올려 주세요.');
  const info = JSON.parse(saved);

  const bytes = Utilities.base64Decode(body.data || '');
  const offset = Number(body.offset);
  const end = offset + bytes.length - 1;
  if (!(offset >= 0) || !bytes.length || end >= info.size) throw new Error('파일 조각이 올바르지 않아요. 처음부터 다시 올려 주세요.');

  const res = UrlFetchApp.fetch(info.url, {
    method: 'put',
    contentType: 'application/octet-stream',
    headers: { 'Content-Range': 'bytes ' + offset + '-' + end + '/' + info.size },
    payload: bytes,
    muteHttpExceptions: true,
    followRedirects: false,
  });
  const code = res.getResponseCode();
  if (code === 308) return { ok: true, done: false };
  if (code !== 200 && code !== 201) {
    throw new Error('드라이브에 저장하지 못했어요. (' + code + ') ' + res.getContentText().slice(0, 200));
  }
  cache.remove(key);
  const file = DriveApp.getFileById(JSON.parse(res.getContentText()).id);
  return { ok: true, done: true, item: record_(info, file) };
}

// 작은 파일을 한 번에 받는 예전 방식 (이전 버전 사이트용)
function uploadWhole_(body) {
  const info = readInfo_(body);
  if (!body.data) throw new Error('파일을 선택해 주세요.');
  const bytes = Utilities.base64Decode(body.data);
  if (bytes.length > 30 * 1024 * 1024) throw new Error('파일이 너무 커요.');
  const file = DriveApp.getFolderById(FOLDER_ID).createFile(Utilities.newBlob(bytes, info.mimeType, info.fileName));
  return { ok: true, item: record_(info, file) };
}

// 링크 공유를 켜고 시트에 한 줄 기록해요.
function record_(info, file) {
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (shareErr) {
    // 학교 계정 정책으로 링크 공유가 막혀 있으면 폴더의 공유 설정을 그대로 따라요.
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = getSheet_();
    const last = sheet.getLastRow();
    let no = 1;
    if (last >= 2) {
      sheet.getRange(2, 1, last - 1, 1).getValues().forEach(function (r) {
        const n = Number(r[0]);
        if (n >= no) no = n + 1;
      });
    }
    const date = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
    const link = file.getUrl();
    sheet.appendRow([no, safe_(info.title), info.grade, safe_(info.subject), safe_(info.uploader), date, safe_(info.fileName), link]);
    sheet.getRange(sheet.getLastRow(), 6).setNumberFormat('yyyy-mm-dd');
    return { no: String(no), title: info.title, grade: info.grade, subject: info.subject, uploader: info.uploader, date: date, fileName: info.fileName, link: link };
  } finally {
    lock.releaseLock();
  }
}

function list_() {
  const sheet = getSheet_();
  const last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, 8).getDisplayValues()
    .filter(function (r) { return r[1] !== ''; })
    .map(function (r) {
      return { no: r[0], title: r[1], grade: r[2], subject: r[3], uploader: r[4], date: r[5], fileName: r[6], link: r[7] };
    });
}

function getSheet_() {
  const book = SpreadsheetApp.openById(SHEET_ID);
  let sheet = book.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = book.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function clean_(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

// 시트에서 수식으로 실행되지 않도록 막아요.
function safe_(text) {
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
