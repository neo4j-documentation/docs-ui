;(function () {
  'use strict'

  // Render-time nav fetching.
  //
  // The page provides its own component+version nav as JSON in <script id="page-nav-data">.
  // The runtime fetch supplies the aggregate (latest of every other docset, all versions
  // of grouped docsets). We combine the two: the current component comes from the page
  // (correct for whatever version the user is on); everything else comes from the fetch
  // (always-fresh aggregate).

  // ---------------------------------------------------------------------------
  // Page context
  // ---------------------------------------------------------------------------

  var navRoot = document.getElementById('nav-root')
  if (!navRoot) return

  // Cheat-sheet pages replace #nav-root with a heading-derived nav synchronously
  // (02-on-this-page.js's buildCheatSheetNav) - there's no real cross-docset nav
  // to aggregate for a single scrollable reference page, and this fetch's async
  // resolution would otherwise land after that replacement and clobber it.
  if (document.body.classList.contains('cheat-sheet')) return

  var body = document.body
  var pageContext = {
    url: body.dataset.pageUrl || '',
    component: body.dataset.pageComponent || '',
    version: body.dataset.pageVersion || '',
    tabs: body.dataset.pageTabs || '',
    tabsGroup: body.dataset.pageTabsGroup || '',
    isTabOverview: !!document.querySelector('.toolbar.is-tab-overview'),
  }

  // The build-time nav of a tab overview page can have a section open: close it now,
  // rather than leave it open until the fetched nav replaces it.
  if (pageContext.isTabOverview) {
    document.querySelectorAll('.nav-menu .docset-title.is-active').forEach(function (li) {
      li.classList.remove('is-active')
    })
  }

  if (!pageContext.tabs) {
    console.debug('[nav-fetch] page has no tab; keeping build-time nav')
    return
  }

  // Site path comes from the playbook's site.url via data-site-path on <body>.
  // Falls back to '' (root) if not set — handles the case where the page was
  // rendered without site-path being stamped.
  var sitePath = body.dataset.sitePath || ''

  // A docset that publishes below the docs root (docs-genai-plugin, at /docs/genai) has a site path that ends with
  // that, but tabs.json is at the docs root, and so is everything its urls point to: they are relative to the
  // docs root. data-docs-path is the path of the docs root, and is only there when it is not the site path.
  // siteSuffix is what the site path has more (/genai): the page url, which is relative to the site root, has it
  // in front of it to be relative to the docs root as well, so the current page is found in the nav.
  var docsPath = body.dataset.docsPath || sitePath
  var siteSuffix = sitePath.indexOf(docsPath + '/') === 0 ? sitePath.slice(docsPath.length) : ''
  pageContext.url = siteSuffix + pageContext.url

  var NAV_URL = docsPath + '/nav/tabs.json'
  var MANIFEST_URL = sitePath + '/local-manifest.json'

  // local-manifest.json (optional). If `localNavOnly: true` is set there, the
  // fetched nav is filtered to only show components present in
  // manifest.components — declutters single-docset previews.
  var localComponents = null
  var localNavOnlyMode = false

  // Set at build time (page-no-local-manifest) for deploys - staging, prod -
  // that never serve this file, so skip the request rather than let it 404.
  // A failed fetch's console noise isn't suppressible from JS once issued,
  // so the only real fix is to not issue it.
  var skipLocalManifest = body.dataset.noLocalManifest === 'true'

  // ---------------------------------------------------------------------------
  // Fetch
  // ---------------------------------------------------------------------------

  Promise.all([
    fetch(NAV_URL, { credentials: 'same-origin' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status)
      return res.json()
    }),
    skipLocalManifest
      ? Promise.resolve(null)
      : fetch(MANIFEST_URL, { credentials: 'same-origin' })
        .then(function (res) { return res.ok ? res.json() : null })
        .catch(function () { return null }),
  ]).then(function (results) {
    var manifest = results[1]
    if (manifest) {
      if (manifest.components) localComponents = manifest.components
      if (manifest.localNavOnly) localNavOnlyMode = true
    }
    replaceNav(results[0])
  }).catch(function (err) {
    console.warn('[nav-fetch] fetch failed; keeping build-time nav:', err.message)
  }).finally(function () {
    // Reveal #nav-root (hidden by default via CSS for tabbed pages) now that
    // this has settled, however it settled - success, fetch failure, or one
    // of replaceNav's internal "keeping build-time nav" early-returns. Any of
    // those leaves a nav worth showing; only the CSS's default-hidden state
    // was ever wrong.
    navRoot.classList.add('nav-ready')
  })

  // ---------------------------------------------------------------------------
  // Orchestration
  // ---------------------------------------------------------------------------

  function replaceNav (allTabs) {
    var tabData = allTabs[pageContext.tabs]
    if (!tabData) {
      console.warn('[nav-fetch] no data for tab "' + pageContext.tabs + '"; keeping build-time nav')
      return
    }

    // If the current component+version is present in the fetched data, that data
    // is already correctly tab-filtered — use it directly. Only fall back to
    // page-nav-data when the component+version isn't in the fetched data (e.g. a
    // non-current page of an ungrouped docset). For docs-home pages this matters:
    // page.navigation contains every module's content-nav mixed together, but
    // tabData['docs'][version] is correctly scoped to the current tab.
    var currentInTabData = !!(
      tabData[pageContext.component] &&
      tabData[pageContext.component][pageContext.version]
    )

    var fetchedHeaders
    var pageHeaders
    if (currentInTabData) {
      fetchedHeaders = buildHeadersFromTabData(tabData, null)
      pageHeaders = []
    } else {
      fetchedHeaders = buildHeadersFromTabData(tabData, pageContext.component)
      pageHeaders = buildHeadersFromPageNav(readPageNav())
    }

    var allHeaders = fetchedHeaders.concat(pageHeaders)
    if (!allHeaders.length) {
      console.warn('[nav-fetch] no nav data to render; keeping build-time nav')
      return
    }

    var combinedNav = aggregateNav(allHeaders, pageContext.tabsGroup, pageContext.version)
    if (!combinedNav.length) {
      console.warn('[nav-fetch] aggregation produced no nav; keeping build-time nav')
      return
    }

    var navList = renderNavigation(combinedNav, 0)
    if (!navList) {
      console.warn('[nav-fetch] aggregation produced no renderable items; keeping build-time nav')
      return
    }
    navRoot.innerHTML = ''
    navRoot.appendChild(navList)

    navRoot.dispatchEvent(new CustomEvent('nav:replaced', { bubbles: true }))
    console.debug('[nav-fetch] nav replaced')
  }

  function readPageNav () {
    var script = document.getElementById('page-nav-data')
    if (!script) return null
    try {
      return JSON.parse(script.textContent)
    } catch (e) {
      console.warn('[nav-fetch] failed to parse page-nav-data:', e.message)
      return null
    }
  }

  // A single-pass tag strip can be bypassed by a crafted string like
  // "<scrip<script>t>", which reassembles into "<script>" after one replace.
  // Loop until a pass makes no further change.
  function stripTags (str) {
    var previous
    do {
      previous = str
      str = str.replace(/<[^>]+>/g, '')
    } while (str !== previous)
    return str
  }

  // ---------------------------------------------------------------------------
  // ComponentHeader construction. Mirrors the consume-mode logic in nav.js,
  // including the promoted/normal split.
  // ---------------------------------------------------------------------------

  function buildHeadersForVersion (component, version, versionData) {
    var headers = []
    var items = versionData.items || []
    var promoted = items.filter(function (item) { return item.navPromote })
    // Exclude tab-overview items: they're never rendered, so a component whose
    // only content is its overview must not produce an (empty) header block.
    // Keep text-only section titles too (e.g. "* *Regular workflow*" written as
    // a flat sibling, not a parent with nested items) - they have neither a url
    // nor child items, but do have content, and renderRegularItem already knows
    // how to render that shape as a .nav-section-header.
    var normal = items.filter(function (item) {
      return !item.navPromote && !item.tabOverview && (item.url || item.content || (item.items && item.items.length))
    })

    // A promoted item with no children (a flat standalone page) has nothing to wrap
    // into a docset block - it's pushed through as-is below, already carrying its own
    // url/content/pageTabs etc. Only promoted sections (real parent items with
    // children) become their own componentHeader block. Mirrors index.js.
    var promotedSectionCount = promoted.filter(function (item) { return item.items && item.items.length }).length
    // Flat promoted pages are pushed as their own sibling top-level entries too (see
    // the promoted.forEach loop below) - they count toward "how many top-level blocks
    // does this component+version contribute" just as much as a promoted section does.
    var flatPromotedCount = promoted.length - promotedSectionCount

    // How many top-level blocks this component+version contributes - see the matching
    // comment in index.js's consumeNav stage, which this function mirrors client-side.
    // Flat promoted pages must be counted here too, or a promoted section sharing a
    // docset with a flat promoted page wrongly looks sole and auto-expands when the
    // current page is actually the flat page, not inside the section.
    var soleBlock = (promotedSectionCount + flatPromotedCount + (normal.length > 0 ? 1 : 0)) === 1

    promoted.forEach(function (item) {
      if (!(item.items && item.items.length)) {
        // Unlike every other branch here, this item is pushed through unwrapped - so
        // it also needs docsetGroup attached directly, or it never enters aggregateNav's
        // docsetGroup version-selection (which skips any item with no docsetGroup
        // entirely) and every version's copy of a flat promoted page (e.g. a
        // promoteAll'd component index or introduction page with no children) shows
        // up simultaneously instead of only the selected version's. Mirrors index.js.
        if (versionData.docsetGroup) item.docsetGroup = versionData.docsetGroup
        headers.push(item)
        return
      }
      var sectionTitle = item.content
        ? stripTags(item.content).trim()
        : versionData.title
      // A promoted item that is also its own linked page would otherwise vanish once
      // wrapped into a section block below - keep it as the section's own first
      // child instead. Mirrors index.js.
      var sectionItems = item.url
        ? [{
          content: item.content,
          url: item.url,
          urlType: item.urlType,
          pageTabs: item.pageTabs,
          tabIndex: item.tabIndex,
          component: item.component,
          componentTitle: item.componentTitle,
          componentVersion: item.componentVersion,
        }].concat(item.items)
        : item.items
      headers.push({
        content: sectionTitle,
        tabIndex: item.tabIndex || versionData.tabIndex || 99999,
        component: component,
        componentVersion: version,
        componentTitle: sectionTitle,
        componentHeader: true,
        soleBlock: soleBlock,
        latest: versionData.latest,
        docsetGroup: versionData.docsetGroup,
        items: sectionItems,
      })
    })

    if (normal.length) {
      headers.push({
        content: versionData.title,
        tabIndex: versionData.tabIndex || 99999,
        component: component,
        componentVersion: version,
        componentTitle: versionData.title,
        componentHeader: true,
        soleBlock: soleBlock,
        latest: versionData.latest,
        docsetGroup: versionData.docsetGroup,
        items: normal,
      })
    }
    return headers
  }

  function buildHeadersFromTabData (tabData, excludeComponent) {
    var headers = []
    Object.keys(tabData).forEach(function (component) {
      if (excludeComponent && component === excludeComponent) return
      // In local-nav-only mode, skip any component not present in the local
      // manifest. Keeps the rendered nav scoped to the writer's own content.
      if (localNavOnlyMode && localComponents && !localComponents[component]) return
      var versions = tabData[component]
      Object.keys(versions).forEach(function (version) {
        if (localNavOnlyMode && localComponents && localComponents[component] &&
            localComponents[component].indexOf(version) === -1) return
        var subHeaders = buildHeadersForVersion(component, version, versions[version])
        subHeaders.forEach(function (h) { headers.push(h) })
      })
    })
    return headers
  }

  function buildHeadersFromPageNav (pageNav) {
    if (!pageNav || !pageNav.length || !pageNav[0] || !pageNav[0].items) return []
    var items = pageNav[0].items
    var sampleItem = items.find(function (i) { return i.componentTitle })
    if (!sampleItem) return []
    var versionData = {
      title: sampleItem.componentTitle,
      tabIndex: sampleItem.tabIndex || 99999,
      latest: false,
      items: items,
    }
    return buildHeadersForVersion(pageContext.component, pageContext.version, versionData)
  }

  // ---------------------------------------------------------------------------
  // Aggregate (tabOverview nesting, docset-group version selection, sort)
  // ---------------------------------------------------------------------------

  function aggregateNav (headerItems, pageGroup, pageVersion) {
    var overviewsByComponent = new Map()
    var trueHeaders = []
    headerItems.forEach(function (item) {
      if (item.tabOverview) {
        var key = item.component + '::' + item.componentVersion
        if (!overviewsByComponent.has(key)) overviewsByComponent.set(key, [])
        overviewsByComponent.get(key).push(item)
      } else {
        trueHeaders.push(item)
      }
    })

    var selectedGroupVersions = new Map()
    trueHeaders.forEach(function (item) {
      if (!item.docsetGroup) return
      var isExactMatch = pageGroup && item.docsetGroup === pageGroup && item.componentVersion === pageVersion
      var existing = selectedGroupVersions.get(item.component)
      if (!existing) {
        selectedGroupVersions.set(item.component, item)
      } else if (isExactMatch) {
        selectedGroupVersions.set(item.component, item)
      } else if (item.latest) {
        var existingIsExactMatch = pageGroup && existing.docsetGroup === pageGroup && existing.componentVersion === pageVersion
        if (!existingIsExactMatch) selectedGroupVersions.set(item.component, item)
      }
    })

    var headersPerKey = new Map()
    trueHeaders.forEach(function (item) {
      if (!item.componentHeader) return
      var key = item.component + '::' + item.componentVersion
      headersPerKey.set(key, (headersPerKey.get(key) || 0) + 1)
    })

    var byTabIndex = new Map()
    trueHeaders.forEach(function (item) {
      // Compared by componentVersion, not object identity - see nav-aggregate.js's
      // matching fix for why identity comparison silently dropped every sibling
      // section a page-tabs-promote-all component produces for its winning version.
      var selected = item.docsetGroup && selectedGroupVersions.get(item.component)
      if (selected && selected.componentVersion !== item.componentVersion) return

      // Only a docset with a single header takes its overview items - see nav-aggregate.js.
      var key = item.component + '::' + item.componentVersion
      if (item.componentHeader && overviewsByComponent.has(key) && headersPerKey.get(key) === 1) {
        item.items = overviewsByComponent.get(key).concat(item.items || [])
      }

      var idx = item.tabIndex || 0
      if (!byTabIndex.has(idx)) byTabIndex.set(idx, [])
      byTabIndex.get(idx).push(item)
    })

    var sortedIndices = Array.from(byTabIndex.keys()).sort(function (a, b) { return a - b })
    var out = []
    sortedIndices.forEach(function (idx) {
      byTabIndex.get(idx).forEach(function (item) { out.push(item) })
    })

    // Match the shape returned by docs-ui/src/helpers/nav-aggregate.js. The
    // template renders the root object as an outer <ul class="nav-list"><li
    // class="nav-item"> wrapper around all componentHeaders, and the CSS
    // depends on that nesting.
    return [{ items: out, root: true, order: 0 }]
  }

  // ---------------------------------------------------------------------------
  // URL helpers
  // ---------------------------------------------------------------------------

  function fixNavPath (url) {
    if (!url) return ''
    var siteParts = docsPath.split('/').filter(Boolean)
    var urlParts = url.split('/').filter(Boolean)
    var stripCount = 0
    for (var i = 0; i < Math.min(siteParts.length, urlParts.length); i++) {
      if (urlParts[i] === siteParts[i]) stripCount++
      else break
    }
    if (stripCount > 0) urlParts.splice(0, stripCount)
    return '/' + siteParts.concat(urlParts).join('/')
  }

  function containsUrl (items, url) {
    if (!items || !Array.isArray(items)) return false
    for (var i = 0; i < items.length; i++) {
      if (items[i].url === url) return true
      if (items[i].items && containsUrl(items[i].items, url)) return true
    }
    return false
  }

  function hasHrefAttr (content) {
    return typeof content === 'string' && content.indexOf('href=') > -1
  }

  // ---------------------------------------------------------------------------
  // DOM construction
  // ---------------------------------------------------------------------------

  function el (tag, attrs, children) {
    var node = document.createElement(tag)
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k]
        if (v == null || v === false) return
        if (k === 'className') node.className = v
        else if (k === 'innerHTML') node.innerHTML = v
        else node.setAttribute(k, v)
      })
    }
    if (children) {
      (Array.isArray(children) ? children : [children]).forEach(function (c) {
        if (c == null) return
        if (typeof c === 'string') node.appendChild(document.createTextNode(c))
        else node.appendChild(c)
      })
    }
    return node
  }

  function renderNavigation (navigation, level) {
    var items = []
    navigation.forEach(function (item) {
      var rendered = renderItem(item, level)
      if (rendered) items.push(rendered)
    })
    if (!items.length) return null
    return el('ul', { className: 'nav-list' }, items)
  }

  function renderItem (item, level) {
    if (item.componentHeader) return renderComponentHeader(item, level)
    if (item.tabOverview) return null
    return renderRegularItem(item, level)
  }

  function renderComponentHeader (item, level) {
    // Overview (page-tab-overview) pages are intentionally not rendered in the left
    // nav — the tab itself already links to that URL. Mirrors nav-tree.hbs.
    var inner = (item.items || []).filter(function (ci) { return !ci.tabOverview })
    var childList = renderNavigation(inner, (level || 0) + 1)
    if (!childList) return null

    var titleClass = 'nav-item docset-title'
    // A docset block is active (expanded) when it belongs to the current page's
    // component+version, or contains the current page (cross-component promoted
    // blocks: a page that lives inside another component's promoted section).
    // The component+version match only counts when this is the sole top-level block
    // for that component+version (item.soleBlock) - page-tabs-promote-sections can
    // split one docset into several sibling blocks sharing the same component+version,
    // and matching on that alone would mark all of them active instead of just the
    // one actually containing the current page. Nothing is opened on a tab overview
    // page.
    var isActiveDocset = !pageContext.isTabOverview && (
      (item.soleBlock && item.component === pageContext.component && item.componentVersion === pageContext.version) ||
      containsUrl(item.items || [], pageContext.url)
    )
    if (isActiveDocset) titleClass += ' is-active'

    var isCurrentComponent = item.component === pageContext.component
    if (isCurrentComponent && item.componentVersion !== pageContext.version) {
      titleClass += ' hidden'
    }

    var titleSpan = el('span', { className: 'nav-text nav-item-toggle' })
    titleSpan.innerHTML = item.componentTitle || ''

    return el('li', {
      className: titleClass,
      'data-component': item.component,
      'data-version': item.componentVersion,
      'data-tabs': item.pageTabs,
      'data-depth': String(level || 0),
    }, [titleSpan, childList])
  }

  function renderRegularItem (item, level) {
    var liClass = 'nav-item'
    if (item.url === pageContext.url) liClass += ' is-current-page'

    var liChildren = []
    if (item.content) {
      if (item.url) {
        var href = item.urlType === 'internal' ? fixNavPath(item.url) : item.url
        var a = el('a', {
          className: 'sidebar-link',
          'data-depth': String(level || 0),
          href: href,
        })
        a.innerHTML = item.content
        if (item.items && item.items.length) {
          // This item is both a linked page and a section with children (e.g. a
          // docset landing page). Render the toggle as its own sibling button inside
          // a row wrapper, not folded into the anchor, so the link navigates and the
          // toggle expands/collapses on its own - mirrors nav-tree.hbs. The row wrapper
          // (rather than making both direct children of the li) keeps the toggle
          // scoped to this one row instead of the li's full (possibly expanded) box,
          // which also contains the nested child list.
          var toggleBtn = el('button', {
            type: 'button',
            className: 'nav-item-toggle nav-item-link-toggle',
            'aria-label': 'Toggle section',
          })
          liChildren.push(el('span', { className: 'nav-item-row' }, [a, toggleBtn]))
        } else {
          liChildren.push(a)
        }
      } else if (item.items && item.items.length) {
        var span = el('span', { className: 'nav-text nav-item-toggle' })
        span.innerHTML = item.content
        liChildren.push(span)
      } else if (hasHrefAttr(item.content)) {
        var raw = document.createElement('span')
        raw.innerHTML = item.content
        liChildren.push(raw)
      } else {
        var headerSpan = el('span', { className: 'nav-text nav-section-header' })
        headerSpan.innerHTML = item.content
        liChildren.push(headerSpan)
      }
    }

    if (item.items && item.items.length) {
      var childList = renderNavigation(item.items, (level || 0) + 1)
      if (childList) liChildren.push(childList)
    }

    return el('li', {
      className: liClass,
      'data-component': item.component,
      'data-version': item.componentVersion,
      'data-tabs': item.pageTabs,
      'data-module': item.module,
      'data-depth': String(level || 0),
    }, liChildren)
  }
})()
