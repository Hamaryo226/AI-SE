<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef } from 'vue'
import { canLookup, createLookup, initial, type View } from './lookup'

const view = shallowRef<View>(initial)
const lookup = createLookup(next => { view.value = next })
window.addEventListener('pagehide', lookup.clear)
onBeforeUnmount(() => {
  window.removeEventListener('pagehide', lookup.clear)
  lookup.dispose()
})

const digits = computed(() => view.value.mode === 'legacy' ? 8 : 12)
const invalid = computed(() => view.value.status === 'invalid' ||
  (!!view.value.number && !view.value.composing && !canLookup(view.value)))
const message = computed(() => {
  if (!view.value.mode) return 'お手元の会員番号の種類を選んでください。'
  if (invalid.value) return `半角数字${digits.value}桁で入力してください。空白や改行は使えません。`
  switch (view.value.status) {
    case 'loading': return '照会しています。'
    case 'found': return '会員が見つかりました。'
    case 'missing': return '照会できる会員が見つかりません。番号の種類と桁をご確認ください。'
    case 'forbidden': return '照会できません。ログイン状態と利用権限をご確認ください。'
    case 'conflict': return '登録情報に不整合があります。管理担当者にご確認ください。'
    case 'failed': return '会員情報を取得できませんでした。時間をおいて再度照会してください。'
    default: return '番号をすべて入力し、「照会する」を押してください。'
  }
})

function edit(event: Event) {
  const input = event.target as HTMLInputElement
  const composing = event.type === 'compositionstart' ||
    (event instanceof InputEvent && event.isComposing)
  lookup.edit(input.value, composing)
}

function paste(event: ClipboardEvent) {
  if (!lookup.checkPaste(event.clipboardData?.getData('text/plain'))) event.preventDefault()
}
</script>

<template>
  <h1>会員照会</h1>
  <form autocomplete="off" @submit.prevent="lookup.submit">
    <fieldset>
      <legend>会員番号の種類</legend>
      <label>
        <input type="radio" name="mode" value="legacy" :checked="view.mode === 'legacy'"
               @change="lookup.select('legacy')">
        旧番号（8桁）
      </label>
      <label>
        <input type="radio" name="mode" value="current" :checked="view.mode === 'current'"
               @change="lookup.select('current')">
        新番号（12桁）
      </label>
    </fieldset>
    <label for="member">会員番号<span v-if="view.mode">（半角数字{{ digits }}桁）</span></label>
    <div class="entry">
      <input id="member" type="text" inputmode="numeric" :value="view.number" :disabled="!view.mode"
             :aria-invalid="invalid" aria-describedby="status" spellcheck="false"
             @input="edit" @compositionstart="edit" @compositionend="edit" @paste="paste" @drop.prevent>
      <button type="submit" :disabled="!canLookup(view)">{{ view.status === 'loading' ? '再照会する' : '照会する' }}</button>
      <button type="button" @click="lookup.clear">クリア</button>
    </div>
  </form>
  <p id="status" role="status">{{ message }}</p>
  <table v-if="view.status === 'found'">
    <caption>照会結果</caption>
    <thead><tr><th scope="col">新会員番号</th><th scope="col">月額（円）</th><th scope="col">更新申請</th></tr></thead>
    <tbody>
      <tr>
        <td>{{ view.member.id }}</td>
        <td>{{ view.member.fee.toLocaleString('ja-JP') }}</td>
        <td>{{ view.member.renew ? '可' : '不可' }}</td>
      </tr>
    </tbody>
  </table>
</template>

<style scoped>
fieldset { border: 0; margin: 0 0 1rem; padding: 0; }
legend, form > label, caption { font-weight: bold; text-align: left; padding: 0; }
fieldset label { display: inline-block; padding: .75rem .5rem .75rem 0; }
.entry { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .5rem; }
#member, button { box-sizing: border-box; padding: .65rem; font: inherit; max-width: 100%; }
#member, td { font-variant-numeric: tabular-nums; }
[aria-invalid="true"] { border: 2px solid #b12626; }
table { border-collapse: collapse; }
th, td { padding: .65rem .4rem; border-bottom: 1px solid #aaa; text-align: left; }
td:nth-child(2) { text-align: right; }
</style>
