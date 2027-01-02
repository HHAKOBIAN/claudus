<script setup lang="ts">
import { computed } from 'vue'
import { chordOf, keyText, shortcuts, tip } from '../keys'
import { openSettings, state } from '../store'
import { FILE_MANAGER } from '../words'
import Modal from './Modal.vue'

/** The ones worth knowing first. All of them are in the settings. */
const FIRST = ['commands', 'new-chat', 'find', 'search', 'next', 'chat', 'write', 'mention', 'model', 'effort-up', 'effort-down', 'ultracode', 'mode', 'stop', 'changes', 'format', 'next-problem', 'go-to-file', 'files', 'terminal', 'run', 'next-tab', 'next-part', 'settings']
const keys = computed(() => shortcuts.value.filter((s) => FIRST.includes(s.id) && chordOf(s.id)).sort((x, y) => FIRST.indexOf(x.id) - FIRST.indexOf(y.id)).map((s) => [s.name, keyText(s.id)]))
</script>

<template>
  <Modal title="How Claudus works" :width="640" @close="state.overlay === 'help' && (state.overlay = null)">
    <p>Claudus shows what Claude Code does, so you can follow the work, check it and lose less time. Each chat runs in the background: start the next one meanwhile, or close Claudus while they work.</p>
    <dl class="states">
      <div><dt><span class="dot needs" />Needs you</dt><dd>It asked something, or it failed. Open it, and choose an answer or write your own.</dd></div>
      <div><dt><span class="dot working" />Working</dt><dd>Busy, itself or its subagents. The list says with what. A message you send now waits its turn.</dd></div>
      <div><dt><span class="dot ready" />Ready</dt><dd>It finished. Bold means that you have not read the answer yet. Look at Changes, then send the next message, or mark it as ended.</dd></div>
      <div><dt><span class="dot" />Ended</dt><dd>Done or stopped. Sending a message starts it again.</dd></div>
    </dl>
    <p class="guide"><button class="link" @click="state.overlay = 'setup'">Open the setup guide</button> <span class="dim">for Claude Code, your sign-in, the look, tools, and a check of your setup.</span></p>
    <h3>Good to know</h3>
    <ul class="tips">
      <li>A file opens as a tab next to the chat. The button at the right of the tabs shows both at once, or gives the file more room.</li>
      <li>Each project can have a window of its own: choose it when you open a folder, or use the button next to a folder in the list. At the top of the list, switch between the agents of this project and those of all projects.</li>
      <li>The line above the message box shows how far Claude is, with a bar for each task that is running. A click shows the whole list. In chats started here, Claude counts its steps for it.</li>
      <li>If Changes is empty because Claude committed its work already, it says how many files that were. Show lists them.</li>
      <li>What you wrote and did not send is kept, also when Claudus closes. A pencil in the list shows where.</li>
      <li>Pictures, PDFs and pages that Claude made open in a tab too. A page gets nothing from the internet until you allow it.</li>
      <li>Websites open in a tab too, such as the one Claude is building: right-click a link in an answer, or use the globe next to the tabs. They have sign-ins of their own and can't reach Claudus or your files. In the <button class="link" @click="openSettings('general')">settings</button> you can have all links open there.</li>
      <li>Markdown files open formatted. Switch to Text at the top to edit them.</li>
      <li>Drop files, images and videos on the chat, or paste them. Claude can't watch videos, so it gets pictures of the moments where something changes, and what is said as text once you set that up in the settings.</li>
      <li>Only what you add goes with a message. An open file is never sent by itself.</li>
      <li>Office, next to Files and Changes, shows every agent as a person at a desk: those of this project, or all of them, just like the list on the left. Click one to open its chat. You can turn it off with the button at its right.</li>
      <li>In its 3D view, a white sheet is a task for a subagent, a green one a result, a blue one a message, and a yellow one is from you.</li>
      <li>Your chair in the office can have a character of your own. Click the floor, the coffee, the sofa or the cat, and it goes there.</li>
      <li>Claudus can remind you to take a break, with something to do that fits the time of the day. Choose after how many minutes in the <button class="link" @click="openSettings('general')">settings</button>, or take one now with {{ keyText('break') || 'Take a break in the list of commands' }}.</li>
      <li>Many agents work in their own copy of the project, called a worktree. The file panel shows that copy.</li>
      <li>Click a path in an answer to copy it, show it in {{ FILE_MANAGER }} or open it here. Files that Claude made for you are under its answer, to save a copy where you want it.</li>
      <li>Click a command to copy or run it, in an answer and also in a question that Claude asks you.</li>
      <li>For a big task, Claude can ask whether subagents should share the work. That is faster and uses more of your plan. You can turn this off in the settings.</li>
      <li>The eye button on a chat chooses what you see: only final answers, short steps or everything, with or without reasoning.</li>
      <li>If your project has ESLint, Prettier, Biome, Ruff, Black, rustfmt or gofmt, Claudus uses them once you allow it: problems are marked in the file and counted in Changes, and Format puts a file in shape. The <button class="link" @click="openSettings('code')">settings</button> say what was found.</li>
      <li>Behind the line with the cursor you see who changed it last, when and why. Each of the reading aids has a switch in the same place.</li>
      <li>Run starts the project on screen. The arrow next to it has build, test and the rest, and shows the command of each. If one fails, hand its output to Claude.</li>
      <li>Extensions give Claude a browser, current documentation and new skills, and give this window new colors, panels and messages. Under Services you connect Gmail, Stripe, Notion and others.</li>
      <li>Search in all chats finds what you or Claude said, in any project, also in chats that ended long ago. It is next to New chat.</li>
      <li>What each chat used is in the menu of your account and in the Context menu of a chat. It shows which chats use up your plan, with their subagents.</li>
      <li>Opus + Sonnet, in the list of models, has Opus write the plan and Sonnet do the work. That costs less than Opus alone.</li>
      <li>Do you have two Claude accounts, such as one for work? Add the other one in the <button class="link" @click="openSettings('accounts')">settings</button>, and choose the account when you start a chat.</li>
      <li>With Remote on, you can follow and answer a chat from claude.ai or your phone.</li>
      <li>Hold {{ keyText('chat').replace('1–9', '') || 'the keys for a chat' }} to see the numbers of the chats. In an open menu, press the number of what you want.</li>
      <li>The terminal button on a conversation shows Claude Code's own screen, with everything it can do.</li>
    </ul>
    <h3>Shortcuts</h3>
    <p>Everything has one, also each model. <button class="link" :title="tip('Shortcuts', 'shortcuts')" @click="openSettings('shortcuts')">See all and change them</button></p>
    <dl class="keys"><div v-for="[what, k] in keys" :key="what"><dt>{{ what }}</dt><dd><kbd>{{ k }}</kbd></dd></div></dl>
  </Modal>
</template>

<style scoped>
h3 { margin: 18px 0 6px; font-weight: 600; color: var(--strong); }
.states { margin-top: 12px; }
.guide { margin-top: 10px; }
.link { color: var(--accent); }
.states div { display: grid; grid-template-columns: 110px 1fr; gap: 10px; padding: 5px 0; }
.states dt { display: flex; align-items: center; gap: 8px; color: var(--strong); }
.states dd { color: var(--dim); }
.tips { list-style: disc; padding-left: 18px; }
.tips li + li { margin-top: 4px; }
.keys { margin-top: 6px; columns: 2; column-gap: 28px; }
.keys div { display: flex; justify-content: space-between; gap: 10px; padding: 4px 0; break-inside: avoid; }
</style>
