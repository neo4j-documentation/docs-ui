'use strict'

module.exports = (nav, tabNav, pageGroup, pageVersion) => {
  if (!tabNav || !tabNav.length) {
    return nav && nav.length ? nav : []
  }

  tabNav = JSON.parse(tabNav)

  const tabIndexMap = new Map()

  if (tabNav[0].items && tabNav[0].items.length) {
    // Separate flat tabOverview items from componentHeader items.
    // tabOverview items need to be nested inside their componentHeader's items
    // so the template can render them as Overview links.
    const overviewsByComponent = new Map()
    const headerItems = []

    tabNav[0].items.forEach((item) => {
      if (item.tabOverview) {
        const key = `${item.component}::${item.componentVersion}`
        if (!overviewsByComponent.has(key)) overviewsByComponent.set(key, [])
        overviewsByComponent.get(key).push(item)
      } else {
        headerItems.push(item)
      }
    })

    // Pre-select which version to show for each grouped component.
    // Priority: exact version match within the same group > latest > first seen.
    // Pages with no group always see latest of every grouped component.
    const selectedGroupVersions = new Map()
    headerItems.forEach((item) => {
      if (!item.docsetGroup) return
      const isExactMatch = pageGroup && item.docsetGroup === pageGroup && item.componentVersion === pageVersion
      const existing = selectedGroupVersions.get(item.component)
      if (!existing) {
        selectedGroupVersions.set(item.component, item)
      } else if (isExactMatch) {
        selectedGroupVersions.set(item.component, item)
      } else if (item.latest) {
        const existingIsExactMatch = pageGroup && existing.docsetGroup === pageGroup && existing.componentVersion === pageVersion
        if (!existingIsExactMatch) selectedGroupVersions.set(item.component, item)
      }
    })

    const headersPerKey = new Map()
    headerItems.forEach((item) => {
      if (!item.componentHeader) return
      const key = `${item.component}::${item.componentVersion}`
      headersPerKey.set(key, (headersPerKey.get(key) || 0) + 1)
    })

    headerItems.forEach((item) => {
      // For grouped items, only show the selected version - compared by componentVersion,
      // not object identity. page-tabs-promote-all can split one component+version into
      // several sibling componentHeader items (Installation, Docker, ...), all carrying the
      // same docsetGroup - comparing by identity kept only the single item object that won
      // the selection above and silently dropped every other section of that same version.
      const selected = item.docsetGroup && selectedGroupVersions.get(item.component)
      if (selected && selected.componentVersion !== item.componentVersion) return

      // Only a docset with a single header takes its overview items. page-tabs-promote-all can split a
      // component+version into several sibling headers; copying the overview page into each made its url
      // "contained" in all of them, so contains-url opened every one of them on the overview page.
      const overviewKey = `${item.component}::${item.componentVersion}`
      if (item.componentHeader && overviewsByComponent.has(overviewKey) && headersPerKey.get(overviewKey) === 1) {
        item.items = [...overviewsByComponent.get(overviewKey), ...(item.items || [])]
      }
      const tabIndex = item.tabIndex || 0
      if (!tabIndexMap.has(tabIndex)) tabIndexMap.set(tabIndex, [])
      tabIndexMap.get(tabIndex).push(item)
    })
  }

  if (nav && nav.length && nav[0].items && nav[0].items.length) {
    const sampleItem = nav[0].items.find((item) => item.component)
    if (sampleItem) {
      const currentComp = sampleItem.component
      const currentVer = sampleItem.componentVersion
      const inTabNav = tabNav[0].items.some(
        (item) => item.componentHeader && item.component === currentComp && item.componentVersion === currentVer
      )
      if (!inTabNav) {
        const tabIndex = sampleItem.tabIndex || 99999
        const title = sampleItem.componentTitle || currentComp
        const injected = {
          content: title,
          tabIndex,
          component: currentComp,
          componentVersion: currentVer,
          componentTitle: title,
          componentHeader: true,
          items: nav[0].items,
        }
        if (!tabIndexMap.has(tabIndex)) tabIndexMap.set(tabIndex, [])
        tabIndexMap.get(tabIndex).push(injected)
      }
    }
  }

  const sortedTabIndices = Array.from(tabIndexMap.keys()).sort((a, b) => a - b)

  if (!sortedTabIndices.length) return nav

  const combinedNav = [{ items: [], root: true, order: 0 }]
  sortedTabIndices.forEach((tabIndex) => combinedNav[0].items.push(...tabIndexMap.get(tabIndex)))

  return combinedNav
}
