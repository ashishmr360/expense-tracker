const FOLDER_NAME = 'Expense backups'
const FILES_TO_KEEP = 30

function openFolder() {
  const folders = DriveApp.searchFolders(`title = '${FOLDER_NAME}' and trashed = false and 'me' in owners`)
  return folders.hasNext() ? folders.next() : DriveApp.createFolder(FOLDER_NAME)
}

function newestFirst(folder) {
  const backups = []
  const files = folder.searchFiles('trashed = false')
  while (files.hasNext()) {
    const file = files.next()
    if (/^expenses-\d{4}-\d\d-\d\d\.json$/.test(file.getName())) backups.push(file)
  }
  return backups.sort((a, b) => b.getName().localeCompare(a.getName()))
}

function doGet() {
  const [latest] = newestFirst(openFolder())
  return ContentService.createTextOutput(latest ? latest.getBlob().getDataAsString() : 'null')
}

function doPost(event) {
  const backup = event.postData.contents
  if (!JSON.parse(backup).expenses.length) throw new Error('Nothing to back up')

  LockService.getScriptLock().waitLock(30000)
  const folder = openFolder()
  const name = `expenses-${Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd')}.json`
  const todaysFile = newestFirst(folder).find(file => file.getName() === name)
  if (todaysFile) todaysFile.setContent(backup)
  else folder.createFile(name, backup, 'application/json')

  newestFirst(folder).slice(FILES_TO_KEEP).forEach(file => file.setTrashed(true))
  return ContentService.createTextOutput('saved')
}
