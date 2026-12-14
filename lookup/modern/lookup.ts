export type Mode = 'legacy' | 'current'
type Member = Readonly<{ id: string; fee: number; renew: boolean }>
type Result =
  | { status: 'idle' | 'invalid' | 'loading' | 'forbidden' | 'missing' | 'conflict' | 'failed' }
  | { status: 'found'; member: Member }
export type View = Readonly<{ mode: Mode | null; number: string; composing: boolean } & Result>

export const initial: View = { mode: null, number: '', composing: false, status: 'idle' }

export function canLookup({ mode, number, composing }: View): boolean {
  return !composing && typeof number === 'string' && (
    (mode === 'legacy' && /^[0-9]{8}$/.test(number)) ||
    (mode === 'current' && /^[0-9]{12}$/.test(number))
  )
}

async function readResult(response: Response, mode: Mode, number: string): Promise<Result> {
  if (response.headers.get('X-Member-Lookup') !== '1') return { status: 'failed' }
  const text = await response.text()
  if (response.status !== 200) {
    if (text === '') {
      switch (response.status) {
        case 400: return { status: 'invalid' }
        case 403: return { status: 'forbidden' }
        case 404: return { status: 'missing' }
        case 409: return { status: 'conflict' }
      }
    }
    return { status: 'failed' }
  }
  const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (mime !== 'application/json') return { status: 'failed' }

  const row: unknown = JSON.parse(text)
  // 文字列以外の数値は月額だけ。parse で丸められる小数や上書きされる重複キーも拒否する。
  const shape = text.replace(/"(?:[^"\\]|\\.)*"/g, '""')
  if (!row || typeof row !== 'object' || Array.isArray(row) ||
      Object.keys(row).length !== 3 || shape.split(':').length !== 4 ||
      !/:\s*(?:0|[1-9][0-9]{0,9})\s*[,}]/.test(shape) ||
      !('id' in row && 'fee' in row && 'renew' in row) ||
      typeof row.id !== 'string' || !/^[0-9]{12}$/.test(row.id) ||
      (mode === 'current' && row.id !== number) ||
      typeof row.fee !== 'number' || !Number.isSafeInteger(row.fee) ||
      row.fee < 0 || row.fee > 9999999999 || typeof row.renew !== 'boolean') {
    return { status: 'failed' }
  }
  return { status: 'found', member: { id: row.id, fee: row.fee, renew: row.renew } }
}

export function createLookup(publish: (view: View) => void, request: typeof fetch = fetch) {
  let view: View = initial
  let active: AbortController | undefined
  let deadline: ReturnType<typeof setTimeout> | undefined
  let disposed = false

  function replace(next: View) {
    cancel()
    if (disposed) return
    view = next
    publish(view)
  }

  function cancel() {
    clearTimeout(deadline)
    deadline = undefined
    const controller = active
    active = undefined
    controller?.abort()
  }

  async function submit() {
    if (disposed) return
    const { mode, number, composing } = view
    if (composing) return
    if (!mode || !canLookup(view)) {
      replace({ mode, number, composing, status: 'invalid' })
      return
    }

    replace({ mode, number, composing, status: 'loading' })
    const controller = new AbortController()
    active = controller
    deadline = setTimeout(() => {
      if (active === controller) replace({ mode, number, composing, status: 'failed' })
    }, 15000)
    let result: Result
    try {
      const response = await request('/api/members/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ mode, number }),
        mode: 'same-origin', cache: 'no-store', redirect: 'error',
        referrerPolicy: 'no-referrer', signal: controller.signal
      })
      result = await readResult(response, mode, number)
    } catch {
      result = { status: 'failed' }
    }
    // 同じ番号で再照会した場合も、本文の受信が終わった時点で要求を区別する。
    if (active !== controller) return
    active = undefined
    replace({ mode, number, composing, ...result })
  }

  return {
    clear() {
      replace(initial)
    },
    select(mode: Mode) {
      replace({ ...initial, mode })
    },
    edit(number: string, composing = false) {
      replace({ mode: view.mode, number, composing, status: 'idle' })
    },
    checkPaste(text: string | undefined) {
      // 単一行の input が改行を除去する前に止める。
      if (text && /^[0-9]+$/.test(text)) return true
      replace({ ...initial, mode: view.mode, status: 'invalid' })
      return false
    },
    submit,
    dispose() {
      disposed = true
      cancel()
      view = initial
    }
  }
}
