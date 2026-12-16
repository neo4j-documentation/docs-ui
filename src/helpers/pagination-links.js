'use strict'

// Antora works out page.previous and page.next from the order of the navigation, with no
// regard for tabs. When a docset has pages on different tabs, the page before or after the
// current one in that order can be on another tab, so the link would take the reader out of
// the tab they are reading.
//
// Returns { previous, next } with a link kept only when its page is on the same tab as the
// current page, or undefined when neither link is left. The tab of a page is the pageTabs of
// its navigation item (set by the tabbed-nav extension, where the section a page is nested
// in decides the tab), falling back to the page-tabs attribute of the page. A link whose tab
// cannot be told is dropped when the current page has a tab. Without any tab information,
// as in a docset that does not use tabs, both links are kept.

function findItem (items, url) {
  let found
  for (const item of items || []) {
    if (item.url === url && item.urlType !== 'external') {
      // an entry for the page itself is better than one for a section of it (url#hash)
      if (!item.hash) return item
      found = found || item
    }
    const inChild = findItem(item.items, url)
    if (inChild && !inChild.hash) return inChild
    found = found || inChild
  }
  return found
}

const normalize = (tab) => (tab ? String(tab).trim() : '')

module.exports = (page) => {
  const navigation = page.navigation || []
  const tabOfUrl = (url) => normalize((findItem(navigation, url) || {}).pageTabs)

  const currentTab = tabOfUrl(page.url) || normalize(page.attributes && page.attributes.tabs)
  const sameTab = (link) => link && normalize(link.pageTabs || tabOfUrl(link.url)) === currentTab

  const previous = sameTab(page.previous) ? page.previous : undefined
  const next = sameTab(page.next) ? page.next : undefined
  return previous || next ? { previous, next } : undefined
}
