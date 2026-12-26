const KEY = 'expense-tracker'
const DRIVE_KEY = 'expense-tracker-drive'
const THREE_DAYS = 3 * 24 * 60 * 60 * 1000
const CATEGORIES = [
  'Food', 'Investment', 'Entertainment', 'Donation', 'Groceries', 'Bike', 'Mom',
  'Transport', 'Fruit & Nut', 'Education', 'Medicine', 'Clothes', 'Travel', 'Gold',
]

const expenseForm = document.querySelector('#expense form')
const incomeForm = document.querySelector('#income form')
const backupInput = document.querySelector('#backup')

const load = () => JSON.parse(localStorage.getItem(KEY)) ?? {
  categories: CATEGORIES.map(name => ({ id: name.toLowerCase().replace(/\W+/g, '-'), name, hidden: false })),
  expenses: [],
  income: {},
}

const loadDrive = () => JSON.parse(localStorage.getItem(DRIVE_KEY)) ?? {}

const updateDrive = changes => localStorage.setItem(DRIVE_KEY, JSON.stringify({ ...loadDrive(), ...changes }))

const save = data => {
  localStorage.setItem(KEY, JSON.stringify(data))
  updateDrive({ unsavedSince: data.expenses.length ? loadDrive().unsavedSince ?? Date.now() : null })
  autoBackup()
}

const update = change => {
  const data = load()
  change(data)
  save(data)
}

const isoDate = date => new Date(date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)

const today = () => isoDate(new Date())

const formatDate = (date, options) => new Date(`${date}T00:00`).toLocaleDateString('en-IN', options)

const monthTitle = month => formatDate(`${month}-01`, { month: 'long', year: 'numeric' })

const addMonths = (month, count) => {
  const [year, number] = month.split('-')
  return isoDate(new Date(year, number - 1 + count)).slice(0, 7)
}

const money = paise => (paise / 100).toLocaleString('en-IN', {
  minimumFractionDigits: 2, trailingZeroDisplay: 'stripIfInteger',
})

const sum = expenses => expenses.reduce((total, { amount }) => total + amount, 0)

const el = (tag, props, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

const toast = message => document.querySelector('output').replaceChildren(el('span', {}, message))

const pager = (title, previous, next) => el('header', {},
  el('a', { href: previous, ariaLabel: 'Previous' }, '‹'),
  el('h1', {}, title),
  el('a', { href: next, ariaLabel: 'Next' }, '›'))

const row = (tag, props, name, detail, value, ...children) => el(tag, { className: 'row', ...props },
  el('span', {}, name, el('small', {}, detail)),
  el('b', {}, value),
  ...children)

const openExpense = ({ id = '', categoryId, amount, date = today(), note = '' }) => {
  const fields = expenseForm.elements
  fields.categoryId.replaceChildren(...load().categories
    .filter(category => !category.hidden || category.id === categoryId)
    .map(category => el('option', { value: category.id }, category.name)))
  fields.id.value = id
  fields.categoryId.value = categoryId
  fields.amount.value = id && amount / 100
  fields.date.value = date
  fields.note.value = note
  fields.delete.hidden = !id
  expenseForm.parentElement.showModal()
}

expenseForm.onsubmit = () => {
  const { id, amount, ...details } = Object.fromEntries(new FormData(expenseForm))
  const expense = { id: id || crypto.randomUUID(), amount: Math.round(amount * 100), ...details }
  update(data => {
    data.expenses = [...data.expenses.filter(other => other.id !== id), expense]
  })
  render()
  toast(`Saved ${money(expense.amount)} in ${expenseForm.elements.categoryId.selectedOptions[0].text}`)
}

expenseForm.elements.delete.onclick = () => {
  if (!confirm('Delete this expense?')) return
  update(data => {
    data.expenses = data.expenses.filter(({ id }) => id !== expenseForm.elements.id.value)
  })
  expenseForm.parentElement.close()
  render()
}

const openIncome = (month, amount) => {
  incomeForm.elements.amount.value = amount === undefined ? '' : amount / 100
  incomeForm.querySelector('p').textContent = `Applies from ${monthTitle(month)} until you change it.`
  incomeForm.onsubmit = () => {
    update(data => {
      data.income[month] = Math.round(incomeForm.elements.amount.value * 100)
    })
    render()
  }
  incomeForm.parentElement.showModal()
}

const lastBackupText = () => {
  const { lastBackup, unsavedSince } = loadDrive()
  if (!lastBackup) return 'Not backed up to Google Drive yet.'
  const time = new Date(lastBackup).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
  return `Last backup to Google Drive: ${time}.${unsavedSince ? ' Newer changes are waiting to be backed up.' : ''}`
}

const sendBackup = async link => {
  const backup = localStorage.getItem(KEY)
  const response = await fetch(link, { method: 'POST', body: backup, signal: AbortSignal.timeout(60000) })
  if (await response.text() !== 'saved') throw new Error('Google Drive did not save the backup')
  updateDrive({ link, lastBackup: Date.now() })
  if (localStorage.getItem(KEY) === backup) updateDrive({ unsavedSince: null })
  document.querySelector('.warning')?.remove()
  document.querySelector('#last-backup')?.replaceChildren(lastBackupText())
}

const autoBackup = () => navigator.locks.request('backup', async () => {
  const { link, unsavedSince } = loadDrive()
  if (link && unsavedSince) await sendBackup(link)
}).catch(() => {})

const backUpNow = async event => {
  event.preventDefault()
  if (!load().expenses.length) return toast('Add an expense or restore a backup first')
  const link = event.target.elements.link.value
  toast('Backing up…')
  try {
    await navigator.locks.request('backup', () => sendBackup(link))
    toast('Backed up to Google Drive')
  } catch {
    toast('Backup failed. Check the link and your internet connection.')
  }
}

const backupWarning = () => {
  const { link, unsavedSince } = loadDrive()
  return link && unsavedSince && Date.now() - unsavedSince > THREE_DAYS
    ? [el('a', { href: '#settings', className: 'warning' }, 'Google Drive backup has not worked for over 3 days. Tap to check.')]
    : []
}

const exportBackup = () => {
  const file = new Blob([JSON.stringify(load())], { type: 'application/json' })
  el('a', { href: URL.createObjectURL(file), download: `expenses-${today()}.json` }).click()
}

const parseBackup = text => {
  try {
    const data = JSON.parse(text)
    return data.categories && data.expenses && data.income && data
  } catch {}
}

backupInput.onchange = async () => {
  const data = parseBackup(await backupInput.files[0].text())
  backupInput.value = ''
  if (!data) return alert('This file is not an expense backup.')
  if (!confirm(`Replace everything in the app with this backup of ${data.expenses.length} expenses?`)) return
  save(data)
  render()
  toast('Backup restored')
}

const categoryScreen = (month, categoryId) => {
  const { categories, expenses } = load()
  const entries = expenses
    .filter(expense => expense.categoryId === categoryId && expense.date.startsWith(month))
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date))
  return [
    el('header', {},
      el('a', { href: `#month/${month}`, ariaLabel: 'Back' }, '‹'),
      el('h1', {}, categories.find(({ id }) => id === categoryId).name)),
    el('section', {},
      el('p', {}, monthTitle(month)),
      el('p', { className: 'total' }, money(sum(entries)))),
    ...entries.map(expense => row('button', { onclick: () => openExpense(expense) },
      formatDate(expense.date, { weekday: 'short', day: 'numeric', month: 'short' }), expense.note, money(expense.amount))),
  ]
}

const screens = {
  add: () => [
    el('h1', {}, 'Add expense'),
    ...backupWarning(),
    el('div', { className: 'grid' }, ...load().categories
      .filter(({ hidden }) => !hidden)
      .map(({ id, name }) => el('button', { onclick: () => openExpense({ categoryId: id }) }, name))),
  ],

  month: (month = today().slice(0, 7), categoryId) => {
    if (categoryId) return categoryScreen(month, categoryId)
    const { categories, expenses, income } = load()
    const lastMonth = addMonths(month, -1)
    const lastMonthName = formatDate(`${lastMonth}-01`, { month: 'long' })
    const current = expenses.filter(({ date }) => date.startsWith(month))
    const previous = expenses.filter(({ date }) => date.startsWith(lastMonth))
    const change = (now, before) => now === before
      ? 'No change'
      : `${now > before ? '↑' : '↓'} ${money(Math.abs(now - before))}`
    const totals = categories
      .map(({ id, name }) => ({
        id,
        name,
        now: sum(current.filter(expense => expense.categoryId === id)),
        before: sum(previous.filter(expense => expense.categoryId === id)),
      }))
      .filter(({ now, before }) => now || before)
      .sort((a, b) => b.now - a.now)
    const currentIncome = income[Object.keys(income).filter(start => start <= month).sort().at(-1)]
    return [
      pager(monthTitle(month), `#month/${lastMonth}`, `#month/${addMonths(month, 1)}`),
      row('button', { onclick: () => openIncome(month, currentIncome) },
        'Income', 'Edit', currentIncome === undefined ? 'Not set' : money(currentIncome)),
      el('section', {},
        el('p', {}, 'Total spent'),
        el('p', { className: 'total' }, money(sum(current))),
        el('p', {}, previous.length ? `${change(sum(current), sum(previous))} from ${lastMonthName}` : '')),
      ...totals.map(({ id, name, now, before }) => row('a', { href: `#month/${month}/${id}` },
        name, previous.length ? change(now, before) : '', money(now),
        el('i', { style: `width: ${100 * now / (totals[0].now || 1)}%` }))),
    ]
  },

  year: (year = today().slice(0, 4)) => {
    const data = load()
    const expenses = data.expenses.filter(({ date }) => date.startsWith(year))
    const months = Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`)
    const spent = (period, id) => sum(expenses.filter(({ date, categoryId }) =>
      date.startsWith(period) && (!id || categoryId === id)))
    const categories = data.categories
      .filter(({ id }) => spent(year, id))
      .sort((a, b) => spent(year, b.id) - spent(year, a.id))
    const thisMonth = today().slice(0, 7)
    const monthsSoFar = months.filter(month => month <= thisMonth)
    const averageRupees = id =>
      Math.round(monthsSoFar.reduce((total, month) => total + spent(month, id), 0) / monthsSoFar.length / 100)
    const cell = (amount, props) => el('td', {}, amount ? el('a', props, money(amount)) : '')
    const matrixRow = (name, id = '') => el('tr', {},
      el('th', {}, name),
      ...months.map(month => cell(spent(month, id), { href: `#month/${month}/${id}` })),
      cell(spent(year, id)),
      cell(averageRupees(id) * 100))
    return [
      pager(year, `#year/${year - 1}`, `#year/${Number(year) + 1}`),
      el('div', { className: 'matrix' }, el('table', {},
        el('tr', {},
          el('th', {}),
          ...months.map(month => el('th', { ariaCurrent: month === thisMonth ? 'date' : 'false' },
            formatDate(`${month}-01`, { month: 'short' }))),
          el('th', {}, 'Total'),
          el('th', {}, 'YTD avg')),
        ...categories.map(({ id, name }) => matrixRow(name, id)),
        matrixRow('Total'))),
    ]
  },

  settings: () => [
    el('h1', {}, 'Settings'),
    el('h2', {}, 'Backup'),
    el('p', { id: 'last-backup' }, lastBackupText()),
    el('form', { className: 'field', onsubmit: backUpNow },
      el('input', {
        name: 'link',
        type: 'url',
        value: loadDrive().link ?? '',
        placeholder: 'Backup script link',
        ariaLabel: 'Backup script link',
        pattern: 'https://script\\.google\\.com/.+/exec',
        title: 'A script.google.com link ending in /exec',
        required: true,
      }),
      el('button', {}, 'Back up now')),
    el('p', {}, 'To restore, download a file from the Expense backups folder in Google Drive, then choose it here.'),
    el('div', { className: 'actions' },
      el('button', { onclick: exportBackup }, 'Export backup'),
      el('button', { onclick: () => backupInput.click() }, 'Restore backup')),
    el('h2', {}, 'Categories'),
    ...load().categories.map(({ id, name, hidden }) => {
      const edit = change => update(data => change(data.categories.find(category => category.id === id)))
      return el('div', { className: 'field' },
        el('input', {
          value: name,
          ariaLabel: 'Category name',
          onchange: ({ target }) => {
            const newName = target.value.trim()
            if (newName) edit(category => { category.name = newName })
            else render()
          },
        }),
        el('label', {},
          el('input', {
            type: 'checkbox',
            checked: !hidden,
            onchange: ({ target }) => edit(category => { category.hidden = !target.checked }),
          }),
          'Show'))
    }),
    el('form', {
      className: 'field',
      onsubmit: event => {
        event.preventDefault()
        const name = event.target.elements.name.value.trim()
        if (!name) return
        update(data => data.categories.push({ id: crypto.randomUUID(), name, hidden: false }))
        render()
      },
    },
    el('input', { name: 'name', placeholder: 'New category', ariaLabel: 'New category', required: true }),
    el('button', {}, 'Add')),
  ],
}

const render = () => {
  const [name, ...params] = (location.hash.slice(1) || 'add').split('/')
  for (const link of document.querySelectorAll('nav a')) {
    link.ariaCurrent = link.hash === `#${name}` ? 'page' : 'false'
  }
  document.querySelector('main').replaceChildren(...screens[name](...params))
  document.querySelector('th[aria-current="date"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

window.onhashchange = () => {
  render()
  scrollTo(0, 0)
}

render()
autoBackup()
window.ononline = autoBackup
document.onvisibilitychange = () => document.hidden || autoBackup()
navigator.storage.persist()
navigator.serviceWorker.register('sw.js')
