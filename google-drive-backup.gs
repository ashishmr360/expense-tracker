const FOLDER_NAME = 'Expense backups'
const FILES_TO_KEEP = 30

function doPost(event) {
  const backup = event.postData.contents
  if (!JSON.parse(backup).expenses.length) throw new Error('Nothing to back up')

  LockService.getScriptLock().waitLock(30000)
  const folders = DriveApp.searchFolders(`title = '${FOLDER_NAME}' and trashed = false and 'me' in owners`)
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(FOLDER_NAME)

  const backups = []
  const files = folder.searchFiles('trashed = false')
  while (files.hasNext()) {
    const file = files.next()
    if (/^expenses-\d{4}-\d\d-\d\d\.json$/.test(file.getName())) backups.push(file)
  }

  const name = `expenses-${Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd')}.json`
  const todaysFile = backups.find(file => file.getName() === name)
  if (todaysFile) todaysFile.setContent(backup)
  else backups.push(folder.createFile(name, backup, 'application/json'))

  backups
    .sort((a, b) => b.getName().localeCompare(a.getName()))
    .slice(FILES_TO_KEEP)
    .forEach(file => file.setTrashed(true))

  return ContentService.createTextOutput('saved')
}
