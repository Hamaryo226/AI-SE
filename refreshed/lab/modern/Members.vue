<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'

type Member = { id: string; fee: number; renew: boolean }
const members = ref<Member[]>([])
const query = ref('')
const state = ref<'loading' | 'failed' | 'ready'>('loading')
const visible = computed(() => members.value.filter(m => m.id.startsWith(query.value)))

function isMember(m: unknown): m is Member {
  return !!m && typeof m === 'object'
    && 'id' in m && typeof m.id === 'string' && /^[0-9]{12}$/.test(m.id)
    && 'fee' in m && typeof m.fee === 'number' && Number.isSafeInteger(m.fee) && m.fee >= 0 && m.fee <= 9999999999
    && 'renew' in m && typeof m.renew === 'boolean'
}

onMounted(async () => {
  try {
    const response = await fetch('/api/members', { mode: 'same-origin', cache: 'no-store' })
    if (!response.ok) throw new Error()
    const rows: unknown = await response.json()
    if (!Array.isArray(rows) || !rows.every(isMember)) throw new Error()
    members.value = rows
    state.value = 'ready'
  } catch {
    state.value = 'failed'
  }
})
</script>

<template>
  <h1>会員照会</h1>
  <p role="status" v-if="state === 'loading'">会員情報を取得しています。</p>
  <p role="alert" v-else-if="state === 'failed'">会員情報を取得できませんでした。利用権限と接続を確認してください。</p>
  <template v-else>
    <label for="member">会員番号（12桁）</label>
    <input id="member" v-model="query" inputmode="numeric" maxlength="12" pattern="[0-9]{12}">
    <table>
      <thead><tr><th>会員番号</th><th>月額（円）</th><th>更新申請</th></tr></thead>
      <tbody>
        <tr v-for="row in visible" :key="row.id">
          <td>{{ row.id }}</td><td>{{ row.fee }}</td><td>{{ row.renew ? '可' : '不可' }}</td>
        </tr>
      </tbody>
    </table>
    <p v-if="!visible.length">該当する会員はありません。</p>
  </template>
</template>
