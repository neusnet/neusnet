/**
 * Shared Footer Component for the Neusnet Node UI.
 * Ensures aesthetic consistency across Dashboard, Explorer, and Error pages.
 * 
 * @param info - The informative text to display (e.g., version, node ID).
 * @param withQuote - Whether to display the signature Miku quote.
 * @returns The HTML string for the footer.
 */
export function renderFooter(info: string, withQuote: boolean = false): string {
  return `
    <footer>
        <span class="footer-info">${info}</span>
        ${withQuote ? `<span class="miku-quote">"The world is hers, but she can share it with you."</span>` : ""}
    </footer>
  `;
}
