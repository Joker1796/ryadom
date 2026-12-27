// Рядом · отдельный проект Apps Script. Один раз запустите setup из редактора.
// В разделе «Свойства скрипта» появится RYADOM_ACCESS. Не публикуйте его.
function setup() {
  const props = PropertiesService.getScriptProperties()
  const lock = LockService.getScriptLock()
  lock.waitLock(20000)
  try {
    let id = props.getProperty('RYADOM_SHEET')
    if (!id) {
      const book = SpreadsheetApp.create('Рядом')
      const sheet = book.getSheets()[0]
      sheet.setName('Дневник')
      sheet.getRange(1, 1, 1, 4).setValues([['Версия', 'Последнее изменение', 'Частей', 'Зашифрованный дневник']]).setFontWeight('bold')
      sheet.setFrozenRows(1)
      sheet.setColumnWidth(2, 190)
      sheet.getRange(2, 1).setValue(0)
      SpreadsheetApp.flush()
      id = book.getId()
      props.setProperty('RYADOM_SHEET', id)
    }
    if (!props.getProperty('RYADOM_ACCESS')) {
      props.setProperty('RYADOM_ACCESS', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''))
    }
    console.log('Готово. Откройте «Настройки проекта» → «Свойства скрипта».')
  } finally {
    lock.releaseLock()
  }
}

function response_(data) {
  return ContentService.createTextOutput(JSON.stringify({app:'ryadom-v1', ...data}))
    .setMimeType(ContentService.MimeType.JSON)
}

function doPost(e) {
  try {
    const raw = e.postData.contents
    if (raw.length > 6000000) return response_({error:'size'})
    const req = JSON.parse(raw)
    const props = PropertiesService.getScriptProperties()
    const access = props.getProperty('RYADOM_ACCESS')
    if (!access || req.app !== 'ryadom-v1' || req.access !== access)
      return response_({error:'denied'})
    if (!Number.isSafeInteger(req.rev) || req.rev < 0 ||
        (req.blob !== undefined && (typeof req.blob !== 'string' ||
        !/^v1\.[A-Za-z0-9+/]{16}\.[A-Za-z0-9+/]{24,}={0,2}$/.test(req.blob))))
      return response_({error:'invalid'})

    const lock = LockService.getScriptLock()
    lock.waitLock(20000)
    try {
      const sheet = SpreadsheetApp.openById(props.getProperty('RYADOM_SHEET')).getSheetByName('Дневник')
      const [rev, , count] = sheet.getRange(2, 1, 1, 3).getValues()[0]
      if (!Number.isSafeInteger(rev) || rev < 0 ||
          (rev > 0 && (!Number.isInteger(count) || count < 1 || count > 150)))
        throw Error('storage')
      // Проверка версии и запись проходят под одной блокировкой.
      if (req.rev !== rev) {
        if (!rev) throw Error('storage')
        const parts = sheet.getRange(2, 4, 1, count).getValues()[0]
        if (!parts.every(p => typeof p === 'string' && p.startsWith('~'))) throw Error('storage')
        return response_({ok:true, rev, blob:parts.map(p => p.slice(1)).join('')})
      }
      if (!req.blob) return response_({ok:true, rev})
      // Каждая часть помещается в ячейку. Префикс исключает формулы и преобразование в число.
      const parts = req.blob.match(/.{1,40000}/g).map(p => '~' + p)
      const row = [rev + 1, new Date(), parts.length, ...parts]
      while (row.length < 3 + count) row.push('')
      const cols = sheet.getMaxColumns()
      if (row.length > cols) sheet.insertColumnsAfter(cols, row.length - cols)
      sheet.getRange(2, 1, 1, row.length).setValues([row])
      SpreadsheetApp.flush()
      return response_({ok:true, rev:rev + 1, saved:true})
    } finally {
      lock.releaseLock()
    }
  } catch (err) {
    return response_({error:'storage'})
  }
}
