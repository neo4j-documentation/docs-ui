'use strict'

// A docset that publishes below the docs root, such as docs-genai-plugin at /docs/genai, has a site.url that ends
// with that (https://neo4j.com/docs/genai/), because Antora puts the site path in front of every page url. But the
// docs root, where nav/tabs.json, the assets and the pages of the other docsets are, is above it, and so is every
// url in the nav: they are relative to the docs root (/genai/plugin/25/, /graph-data-science/2026.11/).
//
// The docs-url attribute of the page (the DOCS_URL of the build, exposed as page-docs-url by the tabbed-nav
// extension) is the docs root: https://neo4j.com/docs, or the staging docs root. When it is set, and the path of
// the site.url is below its path, the site url has a suffix (/genai) and the docs root is not the site root.
// Otherwise there is no suffix, and everything is as it was, with the site root as the docs root.
//
// One helper, because Antora loads each helper on its own, so a helper cannot require another:
//   docs-root 'url' page site            the URL of the docs root: the site.url as it is, unless there is a suffix
//   docs-root 'page-url' page site       page.url relative to the docs root: the suffix, then page.url
//   docs-root 'path' page site           the path of the docs root, only when there is a suffix, else ''
//   docs-root 'ui' page site uiRootPath  where the UI assets are: uiRootPath, or at the docs root when there is a suffix

function pathOf (url) {
  try {
    return new URL(url).pathname.replace(/\/+$/, '')
  } catch (e) {
    return ''
  }
}

module.exports = (what, page, site, uiRootPath) => {
  const siteUrl = site && site.url
  const docsUrl = String((page && page.attributes && page.attributes['docs-url']) || '').replace(/\/+$/, '')
  const sitePath = pathOf(siteUrl)
  const docsPath = docsUrl ? pathOf(docsUrl) : sitePath
  const suffix = docsUrl && sitePath.startsWith(docsPath + '/') ? sitePath.slice(docsPath.length) : ''
  switch (what) {
    case 'url':
      return suffix ? docsUrl : (siteUrl || '#')
    case 'page-url':
      return suffix + page.url
    case 'path':
      return suffix ? docsPath : ''
    case 'ui':
      return suffix ? docsUrl + ((site.ui && site.ui.url) || '/assets') : uiRootPath
    default:
      return ''
  }
}
