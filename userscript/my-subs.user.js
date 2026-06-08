// ==UserScript==
// @name         My Subs
// @description  Determine the best matching subtitle on "my-subs.co".
// @version      1.0.0
// @match        *://*.my-subs.co/versions-*
// @match        *://*.my-subs.co/downloads/*
// @icon         https://my-subs.co/images/logo.png
// @require      https://cdn.jsdelivr.net/npm/@warren-bank/disable-module-loaders@1.0.0/js/disable-module-loaders.js
// @require      https://cdn.jsdelivr.net/npm/sha-1@1.0.0/dist/sha1.umd.js
// @run-at       document-end
// @grant        unsafeWindow
// @homepage     https://github.com/warren-bank/crx-my-subs/tree/userscript/es6
// @supportURL   https://github.com/warren-bank/crx-my-subs/issues
// @downloadURL  https://github.com/warren-bank/crx-my-subs/raw/userscript/es6/userscript/my-subs.user.js
// @updateURL    https://github.com/warren-bank/crx-my-subs/raw/userscript/es6/userscript/my-subs.user.js
// @namespace    warren-bank
// @author       Warren Bank
// @copyright    Warren Bank
// ==/UserScript==

// ----------------------------------------------------------------------------- user options

const user_options = {
  "subtitle_versions": {
    "language_filter": "english",
    "filter": true,
    "redirect_to_best_match": false
  },
  "data_uri": {
    "remove_padding": true
  },
  "airplay_receiver": {
    "host": "",
    "port": "8192"
  },
  "debug": true
}

// ----------------------------------------------------------------------------- misc utils

if (user_options.subtitle_versions.language_filter)
  user_options.subtitle_versions.language_filter = user_options.subtitle_versions.language_filter.toLowerCase()

const empty_dom_node = node => {
  if (!node || !(node instanceof Node)) return

  while (node.childNodes.length)
    node.removeChild(node.childNodes[0])
}

const make_element = (elementName, html, text) => {
  const el = unsafeWindow.document.createElement(elementName)

  if (html)
    el.innerHTML = html

  if (text)
    el.textContent = text

  return el
}

// ----------------------------------------------------------------------------- cookie management

const get_cookie_value = (key) => {
  const pattern = new RegExp('(?:^|;)\\s*' + key + '\\s*=\\s*([^;]+)(?:;|$)')
  const cookies = unsafeWindow.document.cookie
  const matches = pattern.exec(cookies)
  return (matches && matches.length) ? matches[1] : ''
}

const set_cookie_value = (key, val) => {
  unsafeWindow.document.cookie = `${key}=${val};domain=${unsafeWindow.location.hostname};path=${unsafeWindow.location.pathname};max-age=${60*60*24*365}`
}

const persist_form_fields = (airplay_host, airplay_port, airplay_tls) => {
  set_cookie_value('airplay_host', airplay_host)
  set_cookie_value('airplay_port', airplay_port)
  set_cookie_value('airplay_tls',  (airplay_tls ? '1' : '0'))
}

// ----------------------------------------------------------------------------- subtitle versions

const process_subtitle_versions = () => {
  if (!user_options.subtitle_versions.filter && !user_options.subtitle_versions.redirect_to_best_match) return

  const subtitle_versions = normalize_subtitle_versions()
    .filter(obj => obj.language === user_options.subtitle_versions.language_filter)
    .sort((a,b) => b.downloads - a.downloads)
  if (!subtitle_versions.length) return

  if (user_options.debug)
    console.log(subtitle_versions)

  if (user_options.subtitle_versions.redirect_to_best_match)
    unsafeWindow.location = subtitle_versions[0].url
  else
    rewrite_dom_for_subtitle_versions(subtitle_versions)
}

// return [{name, url, language, downloads}]
const normalize_subtitle_versions = () => {
  const downloads_regex = /downloads\s*:\s*(\d+)/i

  return [...unsafeWindow.document.querySelectorAll('div.row > div.col-md-8 + div.col-md-4 > a[href^="/downloads/"]')]
    .map($a => {
      const $div_right  = $a.parentElement                   // div.col-md-4
      const $div_left   = $div_right.previousElementSibling  // div.col-md-8
      const $div_row    = $div_right.parentElement           // div.row
      const $container  = $div_row.parentElement
      const $version    = $container.querySelector('div.version > i')
      const $version_hi = $container.querySelector('div.version-hearing > i')
      const $lang       = $div_left.querySelector('div.lang > i')

      const name = $version ? $version.textContent.trim() : ($version_hi ? `${$version_hi.textContent.trim()}\n(Hearing Impaired)` : null)
      const url = $a.href
      const language = $lang ? $lang.textContent.trim().toLowerCase() : null
      const downloads_match = downloads_regex.exec($div_left.textContent)
      const downloads = downloads_match ? unsafeWindow.parseInt(downloads_match[1], 10) : 0

      return (name && url && language)
        ? {name, url, language, downloads}
        : null
    })
    .filter(obj => !!obj)
}

const rewrite_dom_for_subtitle_versions = subtitle_versions => {
  const $style = make_element('style', null, `
body > table td,
body > table th {
  padding: 4px;
  white-space: pre;
}
body > table td > a[href] {
  white-space: normal;
  word-break: break-all;
}
  `)

  const $table = make_element('table')
  let $tr, $td

  $tr = make_element('tr')
  $table.appendChild($tr)
  const keys = Object.keys(subtitle_versions[0])
  for (const key of keys) {
    $td = make_element('th', null, key)
    $tr.appendChild($td)
  }

  for (const obj of subtitle_versions) {
    $tr = make_element('tr')
    $table.appendChild($tr)
    for (const key of keys) {
      $td = (key === 'url')
        ? make_element('td', `<a href="${obj[key]}">${obj[key]}</a>`, null)
        : make_element('td', null, obj[key])
      $tr.appendChild($td)
    }
  }

  $table.setAttribute('width', '100%')
  $table.setAttribute('border', '1')
  $table.setAttribute('cellpadding', '4')
  $table.style.backgroundColor = 'white'

  const $head = unsafeWindow.document.getElementsByTagName('head')[0]
  $head.appendChild($style)

  const $body = unsafeWindow.document.body
  empty_dom_node($body)
  $body.style.padding = '1em'
  $body.appendChild($table)
}

// ----------------------------------------------------------------------------- subtitle

let date_now = unsafeWindow.Date.now()
const date_increment = 30 * 1000 // 30 secs

const process_subtitle = () => {
  unsafeWindow.Date.now = () => {
    date_now += date_increment
    return date_now
  }

  const urlTimer = unsafeWindow.setInterval(() => {
    const url = unsafeWindow.document.querySelector('a[href]#dlBtn')
    if (url) {
      unsafeWindow.clearInterval(urlTimer)

      const $title = unsafeWindow.document.querySelector('h2')
      const title = ($title ? $title.textContent : unsafeWindow.document.title).trim().replace(/^Download\s+/, '').replace(/\s*|.*$/, '').replace(/\s*Subtitles?$/i, '')

      const subtitle = {url: url.href, title}
      rewrite_dom_for_subtitle(subtitle)
    }
  }, 500)
}

const rewrite_dom_for_subtitle = subtitle => {
  const $style = make_element('style', null, `
.oneline {
  height: 2em;
  line-height: 2em;
  white-space: nowrap;
}
.oneline > * {
  height: 100%;
  vertical-align: middle;
}
.right {
  text-align: right;
  padding-right: 0.5em;
}
.left {
  text-align: left;
}
h3 {
  margin: 0;
}
input[type="text"],
input[type="number"] {
  width: 100%;
}
  `)

  const $table = make_element('table', `
    <tr>
      <td class="oneline right">
        <h3>Subtitle:</h3>
      </td>
      <td class="oneline left">
        <a href="${subtitle.url}">${subtitle.title}</a>
      </td>
    </tr>
    <tr>
      <td colspan="2" class="oneline" align="center">
        <h3>Network Address of AirPlay Receiver:</h3>
      </td>
    </tr>
    <tr>
      <td class="oneline right">
        <label for="airplay_host">Host:</label>
      </td>
      <td class="oneline left">
        <input id="airplay_host" type="text" size="15" placeholder="192.168.0.100" value="${get_cookie_value('airplay_host') || user_options.airplay_receiver.host || ''}">
      </td>
    </tr>
    <tr>
      <td class="oneline right">
        <label for="airplay_port">Port:</label>
      </td>
      <td class="oneline left">
        <input id="airplay_port" type="number" x-type="range" x-min="1" x-max="999999" x-step="1" min="1" max="999999" step="1" size="6" placeholder="8192" value="${get_cookie_value('airplay_port') || user_options.airplay_receiver.port || ''}">
      </td>
    </tr>
    <tr>
      <td class="oneline right">
        <label for="airplay_password">Password:</label>
      </td>
      <td class="oneline left">
        <input id="airplay_password" type="text" size="15">
      </td>
    </tr>
    <tr>
      <td class="oneline right">
        <label for="airplay_tls">HTTPS:</label>
      </td>
      <td class="oneline left">
        <input id="airplay_tls" type="checkbox" ${(get_cookie_value('airplay_tls') === '1') ? 'checked' : ''}>
      </td>
    </tr>
    <tr>
      <td colspan="2" class="oneline" align="center">
        <button id="load_captions">Load Captions</button>
      </td>
    </tr>
  `)

  $table.setAttribute('align', 'center')

  const $head = unsafeWindow.document.getElementsByTagName('head')[0]
  empty_dom_node($head)
  $head.appendChild($style)

  const $body = unsafeWindow.document.body
  empty_dom_node($body)
  $body.style.padding = '1em'
  $body.appendChild($table)

  add_dom_event_listeners_for_subtitle(subtitle)
}

const add_dom_event_listeners_for_subtitle = subtitle => {
  const $load_captions = unsafeWindow.document.querySelector('button#load_captions')

  $load_captions.onclick = async (event) => {
    event.preventDefault()
    event.stopPropagation()

    const data_uri = await convert_url_to_base64_data_uri(subtitle.url)

    const path = '/load-captions'
    const data = `Caption-Location: ${data_uri}`

    send_message(path, data)
  }
}

const convert_url_to_base64_data_uri = url => {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('GET', url, true)
    xhr.responseType = 'blob'
    xhr.onload = () => {
      const reader = new FileReader()
      reader.readAsDataURL(xhr.response)
      reader.onload = () => {
        let data_uri = reader.result

        if (user_options.data_uri.remove_padding) {
          let index_end
          for (index_end = data_uri.length; index_end > 0; index_end--) {
            if (data_uri[index_end - 1] !== '=') break
          }
          if (index_end < data_uri.length) {
            data_uri = data_uri.substring(0, index_end)
          }
        }

        const content_disposition_response_header = xhr.getResponseHeader('content-disposition')
        if (content_disposition_response_header) {
          const filename_regex = /^.*filename="([^"]+)".*$/i
          const match = filename_regex.exec(content_disposition_response_header)

          if (match) {
            const filename = match[1].replace(/[\-\.](WWW\.)?MY-SUBS\.(CO\.)?/ig, '.')

            data_uri += `#${filename}`
          }
        }

        resolve(data_uri)
      }
    }
    xhr.onerror = reject
    xhr.send()
  })
}

let client_ip = null

const send_message = (path, data, callback, is_retry) => {
  const $airplay_host     = unsafeWindow.document.querySelector('input#airplay_host')
  const $airplay_port     = unsafeWindow.document.querySelector('input#airplay_port')
  const $airplay_password = unsafeWindow.document.querySelector('input#airplay_password')
  const $airplay_tls      = unsafeWindow.document.querySelector('input#airplay_tls')

  const host     = $airplay_host.value.trim()
  const port     = $airplay_port.value.trim() || '8192'
  const password = $airplay_password.value.trim()
  const hash     = (client_ip && password && (typeof window.sha1 === 'function'))
    ? window.sha1(`${client_ip}:${password}`)
    : null
  const tls      = $airplay_tls.checked
  const url      = `${ tls ? 'https' : 'http' }://${host}:${port}${path}`

  if (!host) {
    unsafeWindow.alert('AirPlay "host" is required')
    return
  }
  if (!path) {
    unsafeWindow.alert('AirPlay "path" is required')
    return
  }

  const xhr = new unsafeWindow.XMLHttpRequest()

  xhr.onload = () => {
    if (xhr.readyState === 4) {
      if ((xhr.status === 200) && (typeof callback === 'function')) {
        callback(xhr.responseText)
      }
      if (xhr.status === 401) {
        if (xhr.responseText && (client_ip !== xhr.responseText))
          client_ip = xhr.responseText

        if (!is_retry && client_ip && password && (typeof window.sha1 === 'function'))
          send_message(path, data, callback, true)
        else
          unsafeWindow.alert('AirPlay "password" is required')
      }
    }
  }

  if (data) {
    xhr.open("POST", url, true, null, null)
    xhr.setRequestHeader("Content-Type", "text/parameters")
    if (hash)
      xhr.setRequestHeader("X-ExoAirPlayer-Password", hash)
    xhr.send(data)
  }
  else {
    xhr.open("GET", url, true, null, null)
    if (hash)
      xhr.setRequestHeader("X-ExoAirPlayer-Password", hash)
    xhr.send()
  }

  // save network address of AirPlay receiver in cookie
  if (!is_retry)
    persist_form_fields(host, port, tls)
}

// ----------------------------------------------------------------------------- init

const init = () => {
  const pathname = unsafeWindow.location.pathname

  if (pathname.startsWith('/versions-'))
    process_subtitle_versions()
  else if (pathname.startsWith('/downloads/'))
    process_subtitle()
}

if (user_options.debug && (typeof unsafeWindow === 'undefined'))
  window.unsafeWindow = window

if (user_options.debug)
  debugger;

init()
