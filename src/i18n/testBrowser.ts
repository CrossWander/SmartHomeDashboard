// Before every test file: Node calls itself an English browser, and a site with nothing stored would speak English.
Object.defineProperty(navigator, 'languages', { value: ['uk'], configurable: true })
