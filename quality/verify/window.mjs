const key = 'zcash-game-save-v2'

// Две старые истории с верными письмами. Индексы адреса и канала независимы.
function notebook(receive) {
  return {
    version: 2, dataset: '6c420ef72c824df5c1f3348a26f4b154e0f2f146414edc38f5d170e9c5dcacce',
    actions: [['continue'], ['attack', 1, 1, 1], ['attack', 0, 1, 1], ['choose', receive === 'same' ? 0 : 1]],
  }
}

export function windowChecks(requireThat, verifyEnglishScreen) {
  return [
    ['same', 'exchange', 320, 568, 'touch'],
    ['fresh', 'drop', 390, 844, 'touch'],
    ['same', 'drop', 1024, 768, 'keyboard'],
    ['fresh', 'exchange', 1440, 900, 'mouse'],
  ].map(([receive, channel, width, height, input]) => {
    const route = { receive, channel, width, height, input }
    return ['V11-' + receive + '-' + channel,
      ['v2', receive, input, 'Сверка', 'EN', 'Цепочка', 'AQYL', 'Отмена', 'Замена', 'RU', channel, 'hide', 'Перезагрузка'],
      context => verifyWindow(context, requireThat, verifyEnglishScreen, route), { mobile: input === 'touch' }]
  })
}

async function verifyWindow({ page, open, read }, requireThat, verifyEnglishScreen, route) {
  const { receive, channel, width, height, input } = route
  const q = selector => page.locator(selector)
  const use = selector => {
    const button = q(selector)
    if (input === 'keyboard') return button.press('Enter')
    return input === 'touch' ? button.tap() : button.click()
  }
  const language = async code => {
    await use('[data-turning-menu]')
    await use('#language-' + code)
    await page.keyboard.press('Escape')
    requireThat(await q('html').getAttribute('lang') === code && !await q('dialog[open]').count(),
      'После смены языка не закрылось меню или выбрана другая локаль.')
  }
  const expected = notebook(receive)
  const journal = async (phase, writes) => {
    await q('body[data-phase="' + phase + '"]').waitFor()
    const actual = await page.evaluate(name => [localStorage.getItem(name), window.windowWrites], key)
    requireThat(actual[0] === JSON.stringify(expected) && actual[1] === writes,
      'Неверный журнал v2 или число попыток записи на этапе ' + phase + '.')
  }
  const third = await read('check.html?scene=hunt:target3')
  const address = third.target.address
  const short = address.slice(0, 6) + '…' + address.slice(-4)
  const restricted = [address, ...third.graph.nodes.map(node => node.txid)]
  await page.evaluate(([name, save]) => localStorage.setItem(name, save), [key, JSON.stringify(expected)])
  await page.addInitScript(name => {
    const write = Storage.prototype.setItem
    window.windowWrites = 0
    Storage.prototype.setItem = function (id, value) {
      if (this === localStorage && id === name) window.windowWrites++
      return write.call(this, id, value)
    }
  }, key)
  await page.setViewportSize({ width, height })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open('index.html')
  const finding = q('.window-finding')
  const inspect = async checked => {
    await journal('hunt:target3', 0)
    const markup = await q('.turning').innerHTML()
    requireThat(await q('[data-inspect]').getAttribute('aria-expanded') === String(checked)
      && await q('[data-sealed]:visible').count() === 2 && await q('.known b').innerText() === short
      && !await q('[data-case],[data-reveal],[data-memo],[data-time],[data-progress]').count()
      && restricted.every(value => !markup.includes(value)) && !/AQYL|TAZ|→|↔/.test(markup),
    'Сверка потеряла положение, раскрыла закрытые сведения или связала адрес с операциями.')
  }
  await inspect(false)
  const question = await finding.innerText()
  await use('[data-inspect]')
  await inspect(true)
  requireThat(await finding.innerText() !== question, 'После сверки вопрос остался без пояснения.')
  await language('en')
  await verifyEnglishScreen(page, requireThat)
  await inspect(true)
  const result = await finding.innerText()
  await use('[data-chain]')
  await q('.chain').waitFor()
  await page.keyboard.press('Escape')
  await inspect(true)
  requireThat(await finding.innerText() === result && await q('[data-chain]:focus').count() === 1,
    'После закрытия учебного листа потеряно пояснение или фокус.')
  await use('[data-next]')
  expected.actions.push(['continue'])
  await journal('dest', 1)
  const same = receive === 'same'
  const trace = await finding.innerText()
  requireThat(/AQYL/.test(trace) && (same ? /same address/i : /new address/i).test(trace)
    && await q('[data-time]').innerText() === (same ? '1' : '2'), 'Наблюдение AQYL или число выводов расходится с историей.')
  await use('[data-case]')
  await verifyEnglishScreen(page, requireThat)
  const file = await q('dialog[open] .trial-ledger').innerText()
  const markup = await q('.turning').innerHTML()
  requireThat(file.includes('0.008 TAZ') && !/21:(08|09|11|14|17)|Shielded transaction|R → K/.test(file)
    && [short, ...restricted].every(value => !markup.includes(value)) && !await q('[data-sealed],[data-chain],[data-memo],[data-reveal]').count(),
  'В деле нет открытых платежей или появились сведения третьей цели, ключа либо учебной цепочки.')
  await page.keyboard.press('Escape')

  const positions = () => q('[data-choice]').evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().top))
  const initial = await positions()
  const preview = async id => {
    await journal('dest', 1)
    if (await q('html').getAttribute('lang') === 'en') {
      const current = await positions()
      requireThat(initial.length === 2 && current.length === 2 && current.every((top, i) => Math.abs(top - initial[i]) < 1),
        'При просмотре цены кнопки каналов сместились.')
    }
    const cost = await q('[data-cost="' + id + '"]').innerText()
    requireThat(await q('[data-choice][aria-pressed=true]').getAttribute('data-choice') === id
      && await q('[data-confirm-dest="' + id + '"]').isVisible()
      && (id === 'drop' ? /30\s*%/.test(cost) && /показания|testify/.test(cost) : /имя|name/.test(cost)),
    'Предварительный выбор, его цена и подтверждаемый канал не совпадают.')
  }
  const other = channel === 'drop' ? 'exchange' : 'drop'
  const first = same ? other : channel
  await use('[data-choice=' + first + ']')
  await preview(first)
  await use('[data-cancel-dest]')
  await journal('dest', 1)
  requireThat(!await q('[data-cost],[data-confirm-dest],[data-choice][aria-pressed=true]').count(),
    'Отменённый канал остался в черновике.')
  if (!same) {
    await use('[data-choice=' + other + ']')
    await preview(other)
  }
  await use('[data-choice=' + channel + ']')
  await preview(channel)
  await language('ru')
  await preview(channel)
  await use('[data-confirm-dest]')
  expected.actions.push(['choose', channel === 'drop' ? 0 : 1])
  await journal('hide', 2)
  await page.reload()
  await journal('hide', 0)
  requireThat(await q('[data-destination=' + channel + ']').isVisible(), 'Восстановился другой канал вывода.')
  requireThat(!/Закрытая операция/.test(await q('.trial-ledger').textContent()),
    'Посторонние записи вернулись в дело после выбора канала.')
  return { ...route, writes: 2, restored: 'hide' }
}
