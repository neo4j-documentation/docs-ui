// Breadcrumbs are baked into each page when it is built, so their content is adjusted here to
// reach every page without rebuilding the docs: the trail starts with the page's header tab,
// stops at the parent of the current page, and does not repeat a name.
//
// This must run after 00-header.js, which brings the tab links up to date.
;(function () {
  'use strict'

  var list = document.querySelector('.breadcrumbs ul')
  var tabId = document.body.dataset.pageTabs
  if (!list || !tabId) return

  removeCurrentPage()
  addTab()
  removeRepeats()

  function removeCurrentPage () {
    var current = pagePath(window.location.pathname)
    Array.prototype.forEach.call(list.querySelectorAll('li'), function (li) {
      var a = li.querySelector('a')
      if (a && !a.hash && pagePath(a.pathname) === current) list.removeChild(li)
    })
  }

  function addTab () {
    var tab = document.querySelector('.navbar-tabs li[data-tab-id="' + tabId + '"] a')
    if (!tab) return
    var li = document.createElement('li')
    var a = document.createElement('a')
    a.className = 'breadcrumbs-link'
    a.href = tab.getAttribute('href')
    a.textContent = tab.textContent.trim()
    li.appendChild(a)
    list.insertBefore(li, list.firstChild)
  }

  // Of two neighbours with the same name, keeps the first, unless only the second is a link.
  function removeRepeats () {
    var previous = null
    Array.prototype.slice.call(list.children).forEach(function (li) {
      if (!previous || name(previous) !== name(li)) {
        previous = li
      } else if (!previous.querySelector('a') && li.querySelector('a')) {
        list.removeChild(previous)
        previous = li
      } else {
        list.removeChild(li)
      }
    })
  }

  // "Neo4j Cypher" and "cypher" are the same name
  function name (li) {
    return li.textContent.toLowerCase().replace(/&/g, 'and').replace(/^\s*neo4j\s+/, '').replace(/[^a-z0-9]/g, '')
  }

  function pagePath (path) {
    return path.replace(/index\.html$/, '').replace(/(\.html|\/)$/, '')
  }
})()
