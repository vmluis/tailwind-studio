/**
 * Full-page templates — complete pages a user can start from.
 *
 * Original designs consistent with the component library's visual language.
 * Templates are HTML fragments parsed into a page's document root.
 */

export interface PageTemplate {
  id: string;
  name: string;
  description: string;
  build: (siteName: string) => string;
}

const NAV = (siteName: string): string => `<header class="border-b border-gray-200 dark:border-gray-800">
  <nav class="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
    <a href="index.html" class="text-lg font-bold text-gray-900 dark:text-white">${siteName}</a>
    <div class="hidden gap-6 text-sm font-medium text-gray-600 sm:flex dark:text-gray-300">
      <a href="index.html" class="hover:text-gray-900 dark:hover:text-white">Home</a>
      <a href="about.html" class="hover:text-gray-900 dark:hover:text-white">About</a>
      <a href="pricing.html" class="hover:text-gray-900 dark:hover:text-white">Pricing</a>
      <a href="contact.html" class="hover:text-gray-900 dark:hover:text-white">Contact</a>
    </div>
  </nav>
</header>`;

const FOOTER = (siteName: string): string => `<footer class="border-t border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-950">
  <div class="mx-auto max-w-6xl px-4 py-8 text-sm text-gray-500">
    <p>© 2026 ${siteName}. All rights reserved.</p>
  </div>
</footer>`;

export const PAGE_TEMPLATES: PageTemplate[] = [
  {
    id: "landing",
    name: "Landing page",
    description: "Hero, features, testimonials and CTA",
    build: (s) => `${NAV(s)}
<main>
  <section class="bg-white dark:bg-gray-950">
    <div class="mx-auto max-w-6xl px-4 py-24 text-center">
      <span class="inline-flex items-center rounded-full bg-blue-50 px-3 py-1 text-sm font-medium text-blue-700 dark:bg-blue-900/30 dark:text-blue-200">New</span>
      <h1 class="mt-6 text-5xl font-bold tracking-tight text-gray-900 sm:text-6xl dark:text-white">Ship your next idea faster</h1>
      <p class="mx-auto mt-6 max-w-2xl text-lg leading-8 text-gray-600 dark:text-gray-300">A clean starting point for your product landing page, built entirely with Tailwind CSS utilities.</p>
      <div class="mt-10 flex items-center justify-center gap-4">
        <a href="pricing.html" class="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700">Get started</a>
        <a href="about.html" class="text-sm font-semibold text-gray-900 dark:text-white">Learn more →</a>
      </div>
    </div>
  </section>
  <section class="py-16">
    <div class="mx-auto grid max-w-6xl gap-8 px-4 lg:grid-cols-3">
      <div class="rounded-xl border border-gray-200 p-6 dark:border-gray-700">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-white">Fast</h3>
        <p class="mt-2 text-gray-600 dark:text-gray-300">Static output with no runtime overhead.</p>
      </div>
      <div class="rounded-xl border border-gray-200 p-6 dark:border-gray-700">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-white">Responsive</h3>
        <p class="mt-2 text-gray-600 dark:text-gray-300">Looks great on phones, tablets and desktops.</p>
      </div>
      <div class="rounded-xl border border-gray-200 p-6 dark:border-gray-700">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-white">Yours</h3>
        <p class="mt-2 text-gray-600 dark:text-gray-300">Clean markup you fully own and control.</p>
      </div>
    </div>
  </section>
  <section class="bg-gray-50 py-16 dark:bg-gray-900">
    <div class="mx-auto max-w-3xl px-4 text-center">
      <h2 class="text-3xl font-bold text-gray-900 dark:text-white">Ready to begin?</h2>
      <a href="contact.html" class="mt-6 inline-block rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700">Contact us</a>
    </div>
  </section>
</main>
${FOOTER(s)}`,
  },
  {
    id: "about",
    name: "About page",
    description: "Story, values and team",
    build: (s) => `${NAV(s)}
<main class="mx-auto max-w-3xl px-4 py-16">
  <h1 class="text-4xl font-bold tracking-tight text-gray-900 dark:text-white">About us</h1>
  <p class="mt-4 text-lg leading-8 text-gray-600 dark:text-gray-300">${s} builds tools that help people create better websites. This page is yours to rewrite.</p>
  <h2 class="mt-12 text-2xl font-bold text-gray-900 dark:text-white">Our values</h2>
  <ul class="mt-4 list-disc space-y-2 pl-6 text-gray-600 dark:text-gray-300">
    <li>Clarity over cleverness.</li>
    <li>Ship small, ship often.</li>
    <li>Own your tools.</li>
  </ul>
  <h2 class="mt-12 text-2xl font-bold text-gray-900 dark:text-white">The team</h2>
  <div class="mt-6 grid gap-6 sm:grid-cols-3">
    <div class="text-center">
      <div class="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-blue-600 text-lg font-bold text-white">A</div>
      <div class="mt-2 font-semibold text-gray-900 dark:text-white">Alex</div>
      <div class="text-sm text-gray-500">Founder</div>
    </div>
    <div class="text-center">
      <div class="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-blue-600 text-lg font-bold text-white">B</div>
      <div class="mt-2 font-semibold text-gray-900 dark:text-white">Bailey</div>
      <div class="text-sm text-gray-500">Design</div>
    </div>
    <div class="text-center">
      <div class="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-blue-600 text-lg font-bold text-white">C</div>
      <div class="mt-2 font-semibold text-gray-900 dark:text-white">Casey</div>
      <div class="text-sm text-gray-500">Engineering</div>
    </div>
  </div>
</main>
${FOOTER(s)}`,
  },
  {
    id: "contact",
    name: "Contact page",
    description: "Contact form and details",
    build: (s) => `${NAV(s)}
<main class="mx-auto grid max-w-6xl gap-12 px-4 py-16 lg:grid-cols-2">
  <div>
    <h1 class="text-4xl font-bold tracking-tight text-gray-900 dark:text-white">Contact</h1>
    <p class="mt-4 text-gray-600 dark:text-gray-300">We usually reply within one business day.</p>
    <dl class="mt-8 space-y-4 text-sm">
      <div>
        <dt class="font-semibold text-gray-900 dark:text-white">Email</dt>
        <dd class="text-gray-600 dark:text-gray-300">hello@example.com</dd>
      </div>
      <div>
        <dt class="font-semibold text-gray-900 dark:text-white">Phone</dt>
        <dd class="text-gray-600 dark:text-gray-300">+1 (555) 010-2030</dd>
      </div>
      <div>
        <dt class="font-semibold text-gray-900 dark:text-white">Address</dt>
        <dd class="text-gray-600 dark:text-gray-300">123 Market Street, San Francisco, CA</dd>
      </div>
    </dl>
  </div>
  <form class="space-y-4">
    <div>
      <label for="contact-name" class="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">Name</label>
      <input id="contact-name" type="text" class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 dark:border-gray-600 dark:bg-gray-800">
    </div>
    <div>
      <label for="contact-email" class="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">Email</label>
      <input id="contact-email" type="email" class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 dark:border-gray-600 dark:bg-gray-800">
    </div>
    <div>
      <label for="contact-msg" class="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">Message</label>
      <textarea id="contact-msg" rows="5" class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 dark:border-gray-600 dark:bg-gray-800"></textarea>
    </div>
    <button type="submit" class="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">Send message</button>
  </form>
</main>
${FOOTER(s)}`,
  },
  {
    id: "pricing",
    name: "Pricing page",
    description: "Three plans with a comparison table",
    build: (s) => `${NAV(s)}
<main class="mx-auto max-w-6xl px-4 py-16">
  <h1 class="text-center text-4xl font-bold tracking-tight text-gray-900 dark:text-white">Pricing</h1>
  <p class="mt-3 text-center text-gray-600 dark:text-gray-300">Simple pricing for teams of every size.</p>
  <div class="mt-12 grid gap-8 lg:grid-cols-3">
    <div class="rounded-xl border border-gray-200 p-8 dark:border-gray-700">
      <h2 class="text-sm font-semibold uppercase tracking-wide text-gray-500">Starter</h2>
      <p class="mt-2 text-4xl font-bold text-gray-900 dark:text-white">$0<span class="text-base font-normal text-gray-500">/mo</span></p>
      <ul class="mt-6 space-y-2 text-sm text-gray-600 dark:text-gray-300">
        <li>1 project</li><li>Community support</li>
      </ul>
      <a href="contact.html" class="mt-8 block rounded-lg border border-gray-300 px-4 py-2 text-center text-sm font-semibold dark:border-gray-600">Choose Starter</a>
    </div>
    <div class="rounded-xl border-2 border-blue-600 p-8">
      <h2 class="text-sm font-semibold uppercase tracking-wide text-blue-600">Pro</h2>
      <p class="mt-2 text-4xl font-bold text-gray-900 dark:text-white">$29<span class="text-base font-normal text-gray-500">/mo</span></p>
      <ul class="mt-6 space-y-2 text-sm text-gray-600 dark:text-gray-300">
        <li>Unlimited projects</li><li>Priority support</li><li>Custom domains</li>
      </ul>
      <a href="contact.html" class="mt-8 block rounded-lg bg-blue-600 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-blue-700">Choose Pro</a>
    </div>
    <div class="rounded-xl border border-gray-200 p-8 dark:border-gray-700">
      <h2 class="text-sm font-semibold uppercase tracking-wide text-gray-500">Team</h2>
      <p class="mt-2 text-4xl font-bold text-gray-900 dark:text-white">$79<span class="text-base font-normal text-gray-500">/mo</span></p>
      <ul class="mt-6 space-y-2 text-sm text-gray-600 dark:text-gray-300">
        <li>Everything in Pro</li><li>SSO &amp; audit logs</li>
      </ul>
      <a href="contact.html" class="mt-8 block rounded-lg border border-gray-300 px-4 py-2 text-center text-sm font-semibold dark:border-gray-600">Choose Team</a>
    </div>
  </div>
</main>
${FOOTER(s)}`,
  },
  {
    id: "blog",
    name: "Blog listing",
    description: "Article list with excerpts",
    build: (s) => `${NAV(s)}
<main class="mx-auto max-w-4xl px-4 py-16">
  <h1 class="text-4xl font-bold tracking-tight text-gray-900 dark:text-white">Blog</h1>
  <div class="mt-10 space-y-10">
    <article>
      <div class="text-sm text-gray-500">October 1, 2026</div>
      <h2 class="mt-1 text-2xl font-bold text-gray-900 dark:text-white"><a href="#" class="hover:text-blue-600">Designing with Tailwind utilities</a></h2>
      <p class="mt-2 text-gray-600 dark:text-gray-300">A short introduction to composing pages from utility classes instead of bespoke CSS.</p>
    </article>
    <article>
      <div class="text-sm text-gray-500">September 18, 2026</div>
      <h2 class="mt-1 text-2xl font-bold text-gray-900 dark:text-white"><a href="#" class="hover:text-blue-600">Responsive layouts without media queries</a></h2>
      <p class="mt-2 text-gray-600 dark:text-gray-300">How container and grid utilities keep layouts flexible across screen sizes.</p>
    </article>
    <article>
      <div class="text-sm text-gray-500">September 2, 2026</div>
      <h2 class="mt-1 text-2xl font-bold text-gray-900 dark:text-white"><a href="#" class="hover:text-blue-600">Shipping static sites that last</a></h2>
      <p class="mt-2 text-gray-600 dark:text-gray-300">Why static output remains one of the most durable ways to publish on the web.</p>
    </article>
  </div>
</main>
${FOOTER(s)}`,
  },
  {
    id: "docs",
    name: "Documentation",
    description: "Docs shell with sidebar and content",
    build: (s) => `${NAV(s)}
<main class="mx-auto flex max-w-6xl gap-10 px-4 py-12">
  <aside class="hidden w-56 shrink-0 lg:block">
    <nav class="sticky top-8 space-y-2 text-sm">
      <a href="#intro" class="block font-medium text-blue-600">Introduction</a>
      <a href="#install" class="block text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white">Installation</a>
      <a href="#usage" class="block text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white">Usage</a>
      <a href="#faq" class="block text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white">FAQ</a>
    </nav>
  </aside>
  <div class="min-w-0 flex-1">
    <h1 id="intro" class="text-3xl font-bold text-gray-900 dark:text-white">Documentation</h1>
    <p class="mt-4 leading-7 text-gray-600 dark:text-gray-300">This documentation shell has a sticky sidebar and a content column. Replace it with your own guides.</p>
    <h2 id="install" class="mt-10 text-xl font-bold text-gray-900 dark:text-white">Installation</h2>
    <p class="mt-2 leading-7 text-gray-600 dark:text-gray-300">Describe how to install your product here.</p>
    <h2 id="usage" class="mt-10 text-xl font-bold text-gray-900 dark:text-white">Usage</h2>
    <p class="mt-2 leading-7 text-gray-600 dark:text-gray-300">Explain common usage patterns here.</p>
    <h2 id="faq" class="mt-10 text-xl font-bold text-gray-900 dark:text-white">FAQ</h2>
    <p class="mt-2 leading-7 text-gray-600 dark:text-gray-300">Answer common questions here.</p>
  </div>
</main>
${FOOTER(s)}`,
  },
  {
    id: "404",
    name: "404 page",
    description: "Not-found page with a way back",
    build: (s) => `<main class="grid min-h-screen place-items-center bg-white px-4 dark:bg-gray-950">
  <div class="text-center">
    <p class="text-6xl font-bold text-blue-600">404</p>
    <h1 class="mt-4 text-2xl font-bold text-gray-900 dark:text-white">Page not found</h1>
    <p class="mt-2 text-gray-600 dark:text-gray-300">The page you were looking for doesn't exist or has moved.</p>
    <a href="index.html" class="mt-8 inline-block rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700">Back to ${s}</a>
  </div>
</main>`,
  },
];

export const TEMPLATES_BY_ID = new Map(PAGE_TEMPLATES.map((t) => [t.id, t]));
