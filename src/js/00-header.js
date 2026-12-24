// The header HTML is baked into each page when that page is built, but site.js is shared by
// all of them. Bring the baked header up to date here, so that a header change reaches every
// page without rebuilding the docs. The partials render the same header, which keeps pages
// correct without JavaScript and avoids a visible change on freshly built ones.
//
// This must run before the scripts that read or decorate the tabs (05 and 10).
import tabsHelper from '../helpers/tabs'

;(function () {
  'use strict'

  updateBrand(document.querySelector('.navbar-brand'))
  updateTabs(document.querySelector('.navbar-tabs .category-ul'))
  groupIcons(document.querySelector('.header .navbar'))
  placeThemeSwitch(document.getElementById('theme-icon'))

  // Older pages have two links: the logo, and the word "Documentation".
  function updateBrand (brand) {
    if (!brand) return
    var links = brand.querySelectorAll('a.header-home')
    if (links.length < 2) return

    var home = links[0]
    var docs = links[1]
    var title = document.createElement('span')
    title.className = 'navbar-title'
    title.textContent = 'Documentation'
    home.setAttribute('href', docs.getAttribute('href'))
    home.appendChild(title)

    var logo = home.querySelector('img')
    if (logo) logo.setAttribute('alt', 'Neo4j')
    brand.removeChild(docs)
  }

  // Older pages have the icons directly in the navbar, without their wrapper.
  function groupIcons (navbar) {
    if (!navbar || navbar.querySelector('.navbar-icons')) return
    var icons = navbar.querySelectorAll('#docs_chatbot, #docsets-toggle, #theme-icon')
    if (!icons.length) return
    var group = document.createElement('div')
    group.className = 'navbar-icons'
    navbar.insertBefore(group, icons[0])
    Array.prototype.forEach.call(icons, function (icon) { group.appendChild(icon) })
  }

  // On phones the theme switch lives at the bottom of the burger menu, to leave
  // room in the header. Pages without that menu keep it in the header.
  function placeThemeSwitch (themeSwitch) {
    var icons = document.querySelector('.navbar-icons')
    var menu = document.querySelector('.nav-container .panels')
    if (!themeSwitch || !icons || !menu || !document.querySelector('.nav-toggle')) return

    var phone = window.matchMedia('(max-width: 37.4375rem)')
    var place = function () {
      (phone.matches ? menu : icons).appendChild(themeSwitch)
    }
    place()
    if (phone.addEventListener) phone.addEventListener('change', place)
  }

  // Makes the tabs match tabs.js: titles, paths, order, additions and removals.
  function updateTabs (list) {
    if (!list) return
    var baked = {}
    Array.prototype.forEach.call(list.querySelectorAll('li[data-tab-id]'), function (li) {
      baked[li.getAttribute('data-tab-id')] = li
    })

    // Tab links start with the docs root, which differs between sites
    var root = docsRoot(baked)
    if (root === null) return

    var items = tabsHelper.TABS.filter(function (tab) {
      // debug tabs are shown only where the build included them
      return !tab.debug || baked[tab.id]
    }).map(function (tab) {
      var li = baked[tab.id] || createTab(tab.id)
      li.querySelector('a').setAttribute('href', root + tab.path)
      li.querySelector('span').textContent = tab.title
      return li
    })

    while (list.firstChild) list.removeChild(list.firstChild)
    items.forEach(function (li) { list.appendChild(li) })
  }

  // Reads the docs root from a baked tab link: what is left once the tab's path is
  // taken off the end. Get Started is not used, because older pages have it at
  // /get-started/ rather than at the root. Returns null if no link matches.
  function docsRoot (baked) {
    var found = null
    tabsHelper.TABS.some(function (tab) {
      var a = tab.path !== '/' && baked[tab.id] && baked[tab.id].querySelector('a')
      var href = a && a.getAttribute('href')
      if (!href || href.slice(-tab.path.length) !== tab.path) return false
      found = href.slice(0, -tab.path.length)
      return true
    })
    return found
  }

  function createTab (id) {
    var li = document.createElement('li')
    var a = document.createElement('a')
    li.setAttribute('data-tab-id', id)
    a.className = 'header-tab'
    a.appendChild(document.createElement('span'))
    li.appendChild(a)
    return li
  }
})()
