/**
 * Built-in component library — original Tailwind-based building blocks.
 *
 * Each component is an HTML template parsed into the IR at insertion time.
 * Groups organize the library panel; `keywords` powers search.
 */

export interface LibraryComponent {
  id: string;
  name: string;
  group: string;
  keywords: string[];
  html: string;
  /** Shown as a small caption under the name. */
  hint?: string;
}

export const LIBRARY_GROUPS = [
  "Layout",
  "Typography",
  "Forms",
  "Navigation",
  "Cards & Content",
  "Sections",
  "Feedback",
] as const;

export interface LibraryGroup {
  name: string;
  components: LibraryComponent[];
}

const L = (
  id: string,
  name: string,
  group: string,
  keywords: string[],
  html: string,
  hint?: string,
): LibraryComponent => ({ id, name, group, keywords, html, hint });

// ---------------------------------------------------------------------------
// Components
// ---------------------------------------------------------------------------

export const BUILTIN_COMPONENTS: LibraryComponent[] = [
  // ---- Layout ----
  L("section", "Section", "Layout", ["section", "block", "container"],
    `<section class="py-16 px-4">
  <div class="max-w-6xl mx-auto"></div>
</section>`, "Vertical page section"),
  L("container", "Container", "Layout", ["container", "wrapper", "max-width"],
    `<div class="mx-auto w-full max-w-6xl px-4"></div>`, "Centered max-width wrapper"),
  L("grid-2", "Two Column Grid", "Layout", ["grid", "columns", "2"],
    `<div class="grid grid-cols-1 md:grid-cols-2 gap-8"></div>`, "Responsive 2-column grid"),
  L("grid-3", "Three Column Grid", "Layout", ["grid", "columns", "3"],
    `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8"></div>`, "Responsive 3-column grid"),
  L("flex-row", "Flex Row", "Layout", ["flex", "row", "horizontal"],
    `<div class="flex flex-row items-center gap-4"></div>`, "Horizontal flex container"),
  L("flex-col", "Flex Column", "Layout", ["flex", "column", "vertical"],
    `<div class="flex flex-col gap-4"></div>`, "Vertical flex container"),
  L("sidebar-layout", "Sidebar Layout", "Layout", ["sidebar", "aside", "layout"],
    `<div class="flex flex-col md:flex-row gap-8">
  <aside class="w-full md:w-64 shrink-0"></aside>
  <main class="flex-1"></main>
</div>`, "Sidebar + main content"),
  L("spacer", "Spacer", "Layout", ["spacer", "gap", "empty"],
    `<div class="h-16"></div>`, "Vertical whitespace"),

  // ---- Typography ----
  L("heading-1", "Heading 1", "Typography", ["h1", "title", "heading"],
    `<h1 class="text-4xl font-bold tracking-tight text-gray-900 dark:text-white">Page heading</h1>`),
  L("heading-2", "Heading 2", "Typography", ["h2", "title", "heading"],
    `<h2 class="text-3xl font-bold tracking-tight text-gray-900 dark:text-white">Section heading</h2>`),
  L("heading-3", "Heading 3", "Typography", ["h3", "title", "heading"],
    `<h3 class="text-2xl font-semibold text-gray-900 dark:text-white">Subheading</h3>`),
  L("paragraph", "Paragraph", "Typography", ["p", "text", "paragraph"],
    `<p class="text-base leading-7 text-gray-600 dark:text-gray-300">Start writing your content here. Select this text and edit it directly on the canvas.</p>`),
  L("lead", "Lead Paragraph", "Typography", ["lead", "intro", "paragraph"],
    `<p class="text-xl leading-8 text-gray-600 dark:text-gray-300">A larger introduction paragraph for important content.</p>`),
  L("blockquote", "Blockquote", "Typography", ["quote", "blockquote", "cite"],
    `<blockquote class="border-l-4 border-blue-500 pl-4 italic text-gray-700 dark:text-gray-300">
  <p>A meaningful quote from a customer or teammate.</p>
</blockquote>`),
  L("list", "Bullet List", "Typography", ["ul", "list", "bullets"],
    `<ul class="list-disc pl-6 space-y-2 text-gray-700 dark:text-gray-300">
  <li>First item</li>
  <li>Second item</li>
  <li>Third item</li>
</ul>`),
  L("divider", "Divider", "Typography", ["hr", "divider", "separator"],
    `<hr class="border-t border-gray-200 dark:border-gray-700 my-8">`),

  // ---- Forms ----
  L("form-stack", "Form (vertical)", "Forms", ["form", "input", "contact"],
    `<form class="space-y-4">
  <div>
    <label class="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">Email</label>
    <input type="email" class="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="you@example.com">
  </div>
  <div>
    <label class="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">Message</label>
    <textarea rows="4" class="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="Your message"></textarea>
  </div>
</form>`, "Labelled input + textarea"),
  L("input", "Text Input", "Forms", ["input", "text", "field"],
    `<div>
  <label class="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">Label</label>
  <input type="text" class="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-white">
</div>`),
  L("checkbox", "Checkbox", "Forms", ["checkbox", "check", "input"],
    `<label class="flex items-center gap-2 text-gray-700 dark:text-gray-200">
  <input type="checkbox" class="h-4 w-4 rounded border-gray-300 text-blue-600">
  <span>Checkbox label</span>
</label>`),
  L("select", "Select", "Forms", ["select", "dropdown", "option"],
    `<div>
  <label class="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">Choose</label>
  <select class="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-white">
    <option>Option one</option>
    <option>Option two</option>
  </select>
</div>`),

  // ---- Navigation ----
  L("navbar", "Navbar", "Navigation", ["nav", "header", "menu", "navbar"],
    `<header class="border-b border-gray-200 dark:border-gray-800">
  <nav class="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
    <a href="#" class="text-lg font-bold text-gray-900 dark:text-white">Brand</a>
    <div class="hidden sm:flex gap-6 text-sm font-medium text-gray-600 dark:text-gray-300">
      <a href="#" class="hover:text-gray-900 dark:hover:text-white">Features</a>
      <a href="#" class="hover:text-gray-900 dark:hover:text-white">Pricing</a>
      <a href="#" class="hover:text-gray-900 dark:hover:text-white">About</a>
    </div>
    <a href="#" class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Get started</a>
  </nav>
</header>`, "Header with links and CTA"),
  L("breadcrumbs", "Breadcrumbs", "Navigation", ["breadcrumb", "trail", "nav"],
    `<nav aria-label="Breadcrumb" class="text-sm text-gray-500 dark:text-gray-400">
  <ol class="flex gap-2">
    <li><a href="#" class="hover:text-gray-700 dark:hover:text-gray-200">Home</a></li>
    <li aria-hidden="true">/</li>
    <li class="text-gray-900 dark:text-white">Current page</li>
  </ol>
</nav>`),
  L("pagination", "Pagination", "Navigation", ["pagination", "pages", "nav"],
    `<nav class="flex gap-1 text-sm">
  <a href="#" class="rounded-md px-3 py-1.5 text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800">Previous</a>
  <a href="#" class="rounded-md bg-blue-600 px-3 py-1.5 text-white">1</a>
  <a href="#" class="rounded-md px-3 py-1.5 text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800">2</a>
  <a href="#" class="rounded-md px-3 py-1.5 text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800">Next</a>
</nav>`),

  // ---- Cards & Content ----
  L("card", "Card", "Cards & Content", ["card", "box", "panel"],
    `<div class="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-6 shadow-sm">
  <h3 class="text-lg font-semibold text-gray-900 dark:text-white">Card title</h3>
  <p class="mt-2 text-gray-600 dark:text-gray-300">Card description text goes here. Replace it with your own content.</p>
</div>`),
  L("feature-grid", "Feature Grid", "Cards & Content", ["features", "grid", "icons"],
    `<div class="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
  <div class="flex flex-col gap-3">
    <div class="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 font-bold">1</div>
    <h3 class="text-lg font-semibold text-gray-900 dark:text-white">Feature one</h3>
    <p class="text-gray-600 dark:text-gray-300">Describe the first feature of your product or service.</p>
  </div>
  <div class="flex flex-col gap-3">
    <div class="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 font-bold">2</div>
    <h3 class="text-lg font-semibold text-gray-900 dark:text-white">Feature two</h3>
    <p class="text-gray-600 dark:text-gray-300">Describe the second feature of your product or service.</p>
  </div>
  <div class="flex flex-col gap-3">
    <div class="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 font-bold">3</div>
    <h3 class="text-lg font-semibold text-gray-900 dark:text-white">Feature three</h3>
    <p class="text-gray-600 dark:text-gray-300">Describe the third feature of your product or service.</p>
  </div>
</div>`, "Three feature columns"),
  L("pricing-table", "Pricing Cards", "Cards & Content", ["pricing", "plans", "table"],
    `<div class="grid gap-8 lg:grid-cols-3">
  <div class="rounded-xl border border-gray-200 dark:border-gray-700 p-6">
    <h3 class="text-sm font-semibold uppercase tracking-wide text-gray-500">Starter</h3>
    <p class="mt-2 text-4xl font-bold text-gray-900 dark:text-white">$0<span class="text-base font-normal text-gray-500">/mo</span></p>
    <ul class="mt-4 space-y-2 text-sm text-gray-600 dark:text-gray-300">
      <li>1 project</li>
      <li>Community support</li>
    </ul>
    <a href="#" class="mt-6 block rounded-lg border border-gray-300 dark:border-gray-600 px-4 py-2 text-center text-sm font-semibold text-gray-900 dark:text-white">Choose Starter</a>
  </div>
  <div class="rounded-xl border-2 border-blue-600 p-6">
    <h3 class="text-sm font-semibold uppercase tracking-wide text-blue-600">Pro</h3>
    <p class="mt-2 text-4xl font-bold text-gray-900 dark:text-white">$29<span class="text-base font-normal text-gray-500">/mo</span></p>
    <ul class="mt-4 space-y-2 text-sm text-gray-600 dark:text-gray-300">
      <li>Unlimited projects</li>
      <li>Priority support</li>
    </ul>
    <a href="#" class="mt-6 block rounded-lg bg-blue-600 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-blue-700">Choose Pro</a>
  </div>
  <div class="rounded-xl border border-gray-200 dark:border-gray-700 p-6">
    <h3 class="text-sm font-semibold uppercase tracking-wide text-gray-500">Team</h3>
    <p class="mt-2 text-4xl font-bold text-gray-900 dark:text-white">$79<span class="text-base font-normal text-gray-500">/mo</span></p>
    <ul class="mt-4 space-y-2 text-sm text-gray-600 dark:text-gray-300">
      <li>Everything in Pro</li>
      <li>SSO &amp; audit logs</li>
    </ul>
    <a href="#" class="mt-6 block rounded-lg border border-gray-300 dark:border-gray-600 px-4 py-2 text-center text-sm font-semibold text-gray-900 dark:text-white">Choose Team</a>
  </div>
</div>`, "Three pricing plans"),
  L("testimonial", "Testimonial", "Cards & Content", ["testimonial", "quote", "review"],
    `<figure class="rounded-xl bg-gray-50 dark:bg-gray-800/60 p-6">
  <blockquote class="text-gray-800 dark:text-gray-200">"This product changed how our team works. Highly recommended."</blockquote>
  <figcaption class="mt-4 flex items-center gap-3">
    <div class="flex h-10 w-10 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">JD</div>
    <div>
      <div class="text-sm font-semibold text-gray-900 dark:text-white">Jane Doe</div>
      <div class="text-sm text-gray-500">CTO, Example Inc.</div>
    </div>
  </figcaption>
</figure>`),
  L("faq-item", "FAQ Item", "Cards & Content", ["faq", "question", "details"],
    `<details class="group rounded-lg border border-gray-200 dark:border-gray-700 p-4">
  <summary class="flex cursor-pointer items-center justify-between font-medium text-gray-900 dark:text-white">
    Frequently asked question?
    <span class="transition group-open:rotate-180">▾</span>
  </summary>
  <p class="mt-3 text-gray-600 dark:text-gray-300">The answer to the question goes here.</p>
</details>`),
  L("table", "Table", "Cards & Content", ["table", "data", "rows"],
    `<div class="overflow-x-auto">
  <table class="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
    <thead>
      <tr>
        <th class="px-4 py-2 text-left text-sm font-semibold text-gray-900 dark:text-white">Name</th>
        <th class="px-4 py-2 text-left text-sm font-semibold text-gray-900 dark:text-white">Value</th>
      </tr>
    </thead>
    <tbody class="divide-y divide-gray-100 dark:divide-gray-800">
      <tr>
        <td class="px-4 py-2 text-sm text-gray-700 dark:text-gray-300">Row one</td>
        <td class="px-4 py-2 text-sm text-gray-700 dark:text-gray-300">100</td>
      </tr>
      <tr>
        <td class="px-4 py-2 text-sm text-gray-700 dark:text-gray-300">Row two</td>
        <td class="px-4 py-2 text-sm text-gray-700 dark:text-gray-300">200</td>
      </tr>
    </tbody>
  </table>
</div>`, "Data table"),
  L("image", "Image", "Cards & Content", ["image", "img", "picture", "photo"],
    `<figure>
  <img src="https://images.unsplash.com/photo-1497215728101-856f4ea42174?w=1200&q=80" alt="A descriptive alternative text" class="w-full rounded-xl object-cover" width="1200" height="800">
  <figcaption class="mt-2 text-sm text-gray-500">Image caption</figcaption>
</figure>`, "Responsive image (drag your own asset onto it)"),
  L("button", "Button", "Cards & Content", ["button", "cta", "link"],
    `<a href="#" class="inline-flex items-center justify-center rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">Button</a>`),
  L("badge", "Badge", "Cards & Content", ["badge", "tag", "pill", "chip"],
    `<span class="inline-flex items-center rounded-full bg-blue-100 dark:bg-blue-900/40 px-2.5 py-0.5 text-xs font-medium text-blue-800 dark:text-blue-200">Badge</span>`),

  // ---- Sections ----
  L("hero", "Hero", "Sections", ["hero", "header", "landing", "banner"],
    `<section class="bg-white dark:bg-gray-950">
  <div class="mx-auto max-w-6xl px-4 py-24 text-center">
    <span class="inline-flex items-center rounded-full bg-blue-50 dark:bg-blue-900/30 px-3 py-1 text-sm font-medium text-blue-700 dark:text-blue-200">New release</span>
    <h1 class="mt-6 text-5xl font-bold tracking-tight text-gray-900 dark:text-white sm:text-6xl">Build websites visually with Tailwind CSS</h1>
    <p class="mx-auto mt-6 max-w-2xl text-lg leading-8 text-gray-600 dark:text-gray-300">Tailwind Studio lets you design responsive, production-ready pages by dragging components — with clean code underneath.</p>
    <div class="mt-10 flex items-center justify-center gap-4">
      <a href="#" class="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700">Get started</a>
      <a href="#" class="text-sm font-semibold leading-6 text-gray-900 dark:text-white">Learn more <span aria-hidden="true">→</span></a>
    </div>
  </div>
</section>`, "Centered landing hero"),
  L("logo-strip", "Logo Strip", "Sections", ["logos", "brands", "strip"],
    `<section class="border-y border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900">
  <div class="mx-auto max-w-6xl px-4 py-10">
    <p class="text-center text-sm font-semibold uppercase tracking-wide text-gray-500">Trusted by teams at</p>
    <div class="mt-6 grid grid-cols-2 gap-8 sm:grid-cols-4 items-center justify-items-center text-lg font-bold text-gray-400">
      <span>ACME</span><span>Globex</span><span>Initech</span><span>Umbrella</span>
    </div>
  </div>
</section>`),
  L("newsletter", "Newsletter Signup", "Sections", ["newsletter", "email", "signup", "subscribe"],
    `<section class="bg-blue-600 dark:bg-blue-700">
  <div class="mx-auto max-w-2xl px-4 py-16 text-center">
    <h2 class="text-3xl font-bold tracking-tight text-white">Stay in the loop</h2>
    <p class="mt-3 text-blue-100">Get product updates and news. No spam, unsubscribe anytime.</p>
    <form class="mx-auto mt-8 flex max-w-md flex-col gap-3 sm:flex-row">
      <label class="sr-only" for="newsletter-email">Email address</label>
      <input id="newsletter-email" type="email" required placeholder="you@example.com" class="w-full rounded-lg border-0 px-3 py-2 text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-white">
      <button type="submit" class="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-800">Subscribe</button>
    </form>
  </div>
</section>`),
  L("contact-section", "Contact Section", "Sections", ["contact", "form", "section"],
    `<section class="py-20 px-4">
  <div class="mx-auto grid max-w-6xl gap-12 lg:grid-cols-2">
    <div>
      <h2 class="text-3xl font-bold tracking-tight text-gray-900 dark:text-white">Contact us</h2>
      <p class="mt-3 text-gray-600 dark:text-gray-300">Tell us about your project and we will get back within one business day.</p>
      <dl class="mt-8 space-y-2 text-sm text-gray-600 dark:text-gray-300">
        <dt class="font-semibold text-gray-900 dark:text-white">Email</dt>
        <dd>hello@example.com</dd>
        <dt class="font-semibold text-gray-900 dark:text-white">Phone</dt>
        <dd>+1 (555) 010-2030</dd>
      </dl>
    </div>
    <form class="space-y-4">
      <div class="grid gap-4 sm:grid-cols-2">
        <input type="text" placeholder="Name" class="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2">
        <input type="email" placeholder="Email" class="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2">
      </div>
      <textarea rows="5" placeholder="Message" class="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2"></textarea>
      <button type="submit" class="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">Send message</button>
    </form>
  </div>
</section>`),
  L("footer", "Footer", "Sections", ["footer", "bottom", "links"],
    `<footer class="border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950">
  <div class="mx-auto max-w-6xl px-4 py-12">
    <div class="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
      <div>
        <div class="text-lg font-bold text-gray-900 dark:text-white">Brand</div>
        <p class="mt-2 text-sm text-gray-500">Building better websites, visually.</p>
      </div>
      <div>
        <h3 class="text-sm font-semibold text-gray-900 dark:text-white">Product</h3>
        <ul class="mt-3 space-y-2 text-sm text-gray-500">
          <li><a href="#" class="hover:text-gray-900 dark:hover:text-white">Features</a></li>
          <li><a href="#" class="hover:text-gray-900 dark:hover:text-white">Pricing</a></li>
        </ul>
      </div>
      <div>
        <h3 class="text-sm font-semibold text-gray-900 dark:text-white">Company</h3>
        <ul class="mt-3 space-y-2 text-sm text-gray-500">
          <li><a href="#" class="hover:text-gray-900 dark:hover:text-white">About</a></li>
          <li><a href="#" class="hover:text-gray-900 dark:hover:text-white">Contact</a></li>
        </ul>
      </div>
      <div>
        <h3 class="text-sm font-semibold text-gray-900 dark:text-white">Legal</h3>
        <ul class="mt-3 space-y-2 text-sm text-gray-500">
          <li><a href="#" class="hover:text-gray-900 dark:hover:text-white">Privacy</a></li>
          <li><a href="#" class="hover:text-gray-900 dark:hover:text-white">Terms</a></li>
        </ul>
      </div>
    </div>
    <p class="mt-10 text-sm text-gray-400">© <span>2026</span> Brand Inc. All rights reserved.</p>
  </div>
</footer>`, "Four-column footer"),
  L("cta", "Call to Action", "Sections", ["cta", "call to action", "banner"],
    `<section class="bg-gray-900 dark:bg-black">
  <div class="mx-auto max-w-4xl px-4 py-16 text-center">
    <h2 class="text-3xl font-bold tracking-tight text-white">Ready to get started?</h2>
    <p class="mt-3 text-gray-300">Create your first page in minutes.</p>
    <a href="#" class="mt-8 inline-block rounded-lg bg-white px-5 py-3 text-sm font-semibold text-gray-900 hover:bg-gray-100">Start now</a>
  </div>
</section>`),

  // ---- Feedback ----
  L("alert", "Alert", "Feedback", ["alert", "notice", "message", "warning"],
    `<div role="alert" class="flex items-start gap-3 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20 p-4">
  <span class="text-blue-600 dark:text-blue-300 font-bold">i</span>
  <div>
    <h4 class="text-sm font-semibold text-blue-900 dark:text-blue-100">Heads up</h4>
    <p class="mt-1 text-sm text-blue-800 dark:text-blue-200">This is an informational alert message.</p>
  </div>
</div>`),
  L("progress", "Progress Bar", "Feedback", ["progress", "loading", "bar"],
    `<div>
  <div class="flex justify-between text-sm font-medium text-gray-700 dark:text-gray-200">
    <span>Progress</span><span>60%</span>
  </div>
  <div class="mt-2 h-2 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
    <div class="h-full w-3/5 rounded-full bg-blue-600"></div>
  </div>
</div>`),
  L("spinner", "Spinner", "Feedback", ["spinner", "loading", "loader"],
    `<div role="status" class="flex items-center gap-3 text-gray-500">
  <svg class="h-6 w-6 animate-spin" viewBox="0 0 24 24" fill="none">
    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"></path>
  </svg>
  <span class="text-sm">Loading…</span>
</div>`),
];

/** Groups the flat list into ordered sections for the library panel. */
export function groupedLibrary(): { group: string; components: LibraryComponent[] }[] {
  return LIBRARY_GROUPS.map((group) => ({
    group,
    components: BUILTIN_COMPONENTS.filter((c) => c.group === group),
  }));
}

/** Searches the library by name/keywords. */
export function searchLibrary(query: string): LibraryComponent[] {
  const q = query.trim().toLowerCase();
  if (q === "") return BUILTIN_COMPONENTS;
  return BUILTIN_COMPONENTS.filter((c) =>
    c.name.toLowerCase().includes(q) || c.keywords.some((k) => k.includes(q)),
  );
}
