<template>
  <details @toggle="openPanel">
    <summary>CUI 专题制图接口</summary>
    <label>业务操作<select v-model="path" :disabled="busy">
      <option v-for="entry in operations" :key="entry.path" :value="entry.path">{{ entry.label }}</option>
    </select></label>
    <p v-if="schemaNotice" role="status">{{ schemaNotice }}</p>
    <details v-if="schema"><summary>服务端参数定义</summary><pre>{{ JSON.stringify(schema, null, 2) }}</pre></details>
    <FlowParameterFields v-if="schema && parsedArguments" :key="path" :schema="schema" :model-value="parsedArguments" path="cui" :disabled="busy" @update:model-value="setArguments" />
    <details :open="!schema"><summary>脚本参数 JSON</summary><label>请求参数<textarea v-model="argsText" rows="8" :disabled="busy" spellcheck="false" /></label></details>
    <template v-if="path === '/artifacts/upload'">
      <label>排版成图附件<input type="file" :disabled="busy" @change="chooseFile" /></label>
      <p v-pre>按服务端约定，在参数中用 "{{file.base64}}" 填入文件内容，"{{file.name}}" 和 "{{file.type}}" 分别填入文件名和 MIME 类型。</p>
    </template>
    <button type="button" :disabled="busy || !active" @click="execute">{{ busy ? "请求中…" : operation.label }}</button>
    <p v-if="error" role="alert">{{ error }}</p>
    <section v-if="resultText" aria-label="制图接口返回结果">
      <button type="button" @click="download">下载返回结果</button><pre>{{ resultText }}</pre>
    </section>
  </details>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue"
import FlowParameterFields from "./FlowParameterFields.vue"
import { downloadBlob } from "./export-media"
import { getLinkageSchema, runLinkage } from "./thematic-backend"
import { initialArguments, operations, scriptArguments, type Operation } from "./cui-cartography"
import type { FlowSchema } from "./flow-parameters"

const props = defineProps<{ token: string; active: boolean }>()
const path = ref<Operation["path"]>("/thematics/templates")
const operation = computed(() => operations.find(entry => entry.path === path.value)!)
const schema = shallowRef<FlowSchema>()
const schemaNotice = ref("")
const argsText = ref("")
const parsedArguments = computed(() => {
  try {
    const args = JSON.parse(argsText.value)
    return args && typeof args === "object" && !Array.isArray(args) ? args as Record<string, unknown> : undefined
  } catch { return undefined }
})
function setArguments(value: Record<string, unknown>) { argsText.value = JSON.stringify(value, null, 2) }
const file = shallowRef<File>()
const busy = ref(false)
const resultText = ref("")
const error = ref("")
let request: AbortController | undefined

function fillParameters() {
  argsText.value = JSON.stringify(initialArguments(operation.value, schema.value), null, 2)
}
watch(path, () => { fillParameters(); file.value = undefined; error.value = ""; resultText.value = "" }, { immediate: true, flush: "sync" })
watch(argsText, () => { resultText.value = ""; error.value = "" })
function chooseFile(event: Event) { file.value = (event.target as HTMLInputElement).files?.[0]; resultText.value = "" }
function cancel() { request?.abort(); request = undefined; busy.value = false }
watch(() => props.active, active => { if (!active) { cancel() } })
onBeforeUnmount(cancel)

async function openPanel(event: Event) {
  if (!(event.currentTarget as HTMLDetailsElement).open || schema.value || busy.value || !props.active) { return }
  const controller = new AbortController()
  request = controller; busy.value = true
  const previous = argsText.value
  try {
    const definition = await getLinkageSchema(props.token, controller.signal)
    controller.signal.throwIfAborted()
    schema.value = definition; schemaNotice.value = ""
    if (argsText.value === previous) { fillParameters() }
  } catch (err) {
    if (!controller.signal.aborted) { schemaNotice.value = `参数定义暂不可读。可按已获授权的脚本参数调用。\n${err instanceof Error ? err.message : ""}` }
  } finally { if (request === controller) { busy.value = false } }
}
async function attachmentData(source: File) {
  const content = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(",")[1])
    reader.onerror = () => reject(new Error("读取附件失败"))
    reader.readAsDataURL(source)
  })
  return { name: source.name, type: source.type, content }
}
async function execute() {
  if (busy.value || !props.active) { return }
  const controller = new AbortController()
  request = controller; busy.value = true; error.value = ""; resultText.value = ""
  let dispatched = false
  try {
    const attachment = file.value ? await attachmentData(file.value) : undefined
    controller.signal.throwIfAborted()
    const args = scriptArguments(argsText.value, operation.value, attachment)
    dispatched = true
    const response = await runLinkage(props.token, args, controller.signal)
    controller.signal.throwIfAborted()
    resultText.value = JSON.stringify(response, null, 2)
  } catch (err) {
    if (!controller.signal.aborted) {
      error.value = err instanceof Error ? err.message : "制图接口调用失败"
      if (dispatched && operation.value.method === "POST") { error.value += "。再次提交前请核对后台记录。" }
    }
  } finally { if (request === controller) { busy.value = false } }
}
function download() { downloadBlob(new Blob([resultText.value], { type: "application/json" }), operation.value.label + ".json") }
</script>

<style scoped>
details { margin-block: 12px; }
summary { cursor: pointer; font-weight: 600; }
label { display: grid; gap: 5px; margin-block: 10px; }
select, textarea { width: 100%; box-sizing: border-box; font: inherit; color: var(--thematic-ink); background: var(--thematic-control); }
textarea { resize: vertical; }
pre { max-height: 20rem; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
[role=alert] { color: var(--thematic-danger); }
</style>
