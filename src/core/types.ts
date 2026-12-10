// Формат данных игры. Четыре слоя, которые нельзя смешивать:
//   1. Ledger    что лежит в блокчейне и видно всем        (генерирует tools/ledger, руками не правим)
//   2. Disclosure что открыл viewing key                    (генерирует tools/ledger)
//   3. CaseFile  что наблюдатель узнал вне блокчейна        (меняется по ходу игры)
//   4. Graph     выводы из первых трёх                      (всегда пересчитывается, не хранится)
// Правда о том, кому что принадлежит (cast.json), в граф не попадает никогда.

/** Сумма в zatoshi: 1 TAZ = 100_000_000. Только целые числа. */
export type Zat = number
export type Txid = string
export type TAddr = string
export type PersonId = string
export type Pool = 'sapling' | 'orchard' | 'ironwood'

// 1. Публичный слой

export interface PublicTx {
  txid: Txid
  height: number | null
  /** Реальное время блока. Время по сюжету лежит в Step.storyTime. */
  time: number | null
  fee: Zat | null
  vin: { prevTxid: Txid; prevIndex: number; address: TAddr | null; value: Zat }[]
  vout: { index: number; address: TAddr | null; value: Zat }[]
  /** valueBalance > 0: деньги вышли из пула, < 0: вошли. Это открытое поле. */
  shielded: { pool: Pool; actions: number; valueBalance: Zat }[]
}

// 2. Раскрытие по viewing key

export interface Disclosure {
  /** Прозрачные адреса того же счёта: полный ключ открывает и их. */
  transparentAddresses: TAddr[]
  txs: { txid: Txid; notes: Note[] }[]
}

export interface Note {
  pool: Pool
  index: number
  /** Для incoming отправитель НЕ виден даже с ключом: только сумма и memo. */
  direction: 'incoming' | 'outgoing' | 'internal'
  value: Zat
  recipient: string | null
  memo: string | null
}

/** Модуль расшифровки: собирается из tools/reveal командой pnpm wasm, в репозитории его нет. */
export interface RevealModule {
  default: () => Promise<unknown>
  initSync: (from: { module: BufferSource }) => unknown
  /** [{height, hex}] -> Disclosure, всё в JSON. */
  disclose: (key: string, txs: string) => string
  /** [{height, hex}] -> публичная часть тех же транзакций. */
  look: (txs: string) => string
}

// Сценарий: какие переводы сделать в testnet и когда они происходят по сюжету

export type Step = {
  id: string
  /** Шаги одного batch уходят в сеть вместе. Игре это поле не нужно. */
  batch: number
  from: string
} & (
  /** Пополнение кошельков. В игре не показывается никогда. */
  | { kind: 'fund'; to: string[]; hidden: true }
  | {
      kind: 'send' | 'tsend' | 'shield'
      to?: string
      taz?: string
      memo?: string
      hidden?: undefined
      /** Время по сюжету. Настоящее время блока другое. */
      storyTime: string
      /** Шаг виден, когда выполнены все факты, например ["hide:together", "dest:drop"]. */
      when: string[]
    }
)

// 3. Материалы дела: всё, что наблюдатель знает помимо блокчейна

export interface CaseFile {
  /** Утверждения вида «этот адрес принадлежит этому человеку». */
  claims: { a: NodeId; b: NodeId; weight: number; source: string }[]
  /** Полученные viewing key: чей счёт и что ключ открыл. */
  keys: { person: PersonId; disclosure: Disclosure }[]
  /** Возражение против одной улики: ослабляет её, остальные улики той же связи не трогает. */
  refutations: { a: NodeId; b: NodeId; against: string; weight: number }[]
}

// 4. Граф

export type NodeId = string

export type GraphNode =
  | { id: NodeId; kind: 'person'; person: PersonId }
  /** Счёт, открытый ключом. Через него связаны все адреса и операции владельца. */
  | { id: NodeId; kind: 'wallet'; person: PersonId }
  | { id: NodeId; kind: 'address'; address: string; shielded: boolean }
  /** Транзакция с закрытой частью: то самое «????». */
  | { id: NodeId; kind: 'sealed'; txid: Txid; opened: boolean }

/** Факт: деньги прошли. Вероятности у него нет. */
export interface Payment {
  kind: 'payment'
  from: NodeId
  to: NodeId
  txid: Txid
  value: Zat
  source: 'public' | 'key'
  memo?: string
}

/** Вывод: два узла связаны с некоторой уверенностью. */
export interface Link {
  kind: 'link'
  a: NodeId
  b: NodeId
  confidence: number
  reasons: { rule: Rule; weight: number; text: string; disputed?: true }[]
}

export type Rule = 'common-input' | 'amount-match' | 'claim' | 'viewing-key'

export interface Graph {
  nodes: GraphNode[]
  payments: Payment[]
  links: Link[]
}
