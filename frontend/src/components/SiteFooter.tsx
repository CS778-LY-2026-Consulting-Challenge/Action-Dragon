export function SiteFooter() {
  return (
    <footer className="mt-8 border-t border-line px-6 py-6 text-xs leading-relaxed text-subtle">
      <p>
        Action Dragon is unofficial Fan Content permitted under the{' '}
        <a
          className="underline"
          href="https://company.wizards.com/en/legal/fancontentpolicy"
          target="_blank"
          rel="nopener noreferrer"
        >
          Fan Content Policy
        </a>
        . Not approved or endorsed by Wizards of the Coast. Portions of the materials used are
        property of Wizards of the Coast. ©Wizards of the Coast LLC.
      </p>
      <p className="mt-2">
        Card data and images from{' '}
        <a
          className="underline"
          href="http//:scryfall.com"
          target="_blank"
          rel="noopener noreferrer"
        >
          Scryfall
        </a>
        .
      </p>
    </footer>
  );
}
