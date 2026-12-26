import Link from "next/link";
import type { Post } from "@/lib/blog";
import { EXTRA_COMPUTER } from "../../lib/plans";

/**
 * Competitor prices come from each maker's own page, linked in the post. Re-check them, and the
 * date in the text, before changing `updated`.
 */
const PRICES = [
  { name: "Sparkbooth DSLR 7", pay: "$199 once", three: "$199", note: "Upgrades to a new major version may cost extra" },
  { name: "Breeze Remote Pro", pay: "$349 once", three: "$349", note: "12 months of updates; $199 for 12 more" },
  { name: "DSLR Snap", pay: "$168 a year, or $30 a month", three: "$504", note: "2 computers, updates and cloud gallery included" },
  { name: "LumaBooth for Windows (was dslrBooth)", pay: "$204 a year, or $49.99 a month", three: "$612", note: "2 devices and a basic cloud gallery included" },
];

export const photoBoothSoftwareCost: Post = {
  slug: "photo-booth-software-cost",
  title: "How Much Does Photo Booth Software Cost?",
  description:
    "Photo booth software for Windows costs about $170 to $200 a year, or $199 to $349 once. Real prices compared, with three-year totals and the extras to check.",
  published: "2026-12-25",
  updated: "2026-12-26",
  intro:
    "For a Windows booth with a proper camera, expect to pay about $170 to $200 a year for a subscription, or $199 to $349 once for a licence you keep. Which is cheaper depends on how long you run the booth and what you need besides taking photos.",
  body: (
    <>
      <p>
        We make DSLR Snap, so we have a side in this. The prices below come from each company&apos;s own website, checked on 25 December 2026, and every one is linked so you can check it yourself. All are in US dollars, before any tax.
      </p>

      <h2>Photo booth software prices compared</h2>
      <div className="overflow-x-auto rounded-card border border-line">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="bg-surface-2 text-fg">
            <tr>
              <th scope="col" className="p-4 font-semibold">Software</th>
              <th scope="col" className="p-4 font-semibold">Price</th>
              <th scope="col" className="p-4 font-semibold">Three years</th>
              <th scope="col" className="p-4 font-semibold">Good to know</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {PRICES.map((p) => (
              <tr key={p.name}>
                <th scope="row" className="p-4 font-medium text-fg">{p.name}</th>
                <td className="p-4">{p.pay}</td>
                <td className="p-4">{p.three}</td>
                <td className="p-4">{p.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Sources: <a href="https://secure.sparkbooth.com" rel="noopener">Sparkbooth store</a> and <a href="https://kb.sparkbooth.com/article/342-purchasing-a-sparkbooth-license" rel="noopener">licence terms</a>, <a href="https://www.breezesoftware.com/remote-pro" rel="noopener">Breeze Remote Pro</a>, <a href="https://dslrbooth.com/pricing/" rel="noopener">LumaBooth pricing</a> and <Link href="/pricing">our own pricing</Link>. The three-year totals use yearly billing for subscriptions, and the first purchase only for one-off licences.
      </p>

      <h2>Is a one-off licence cheaper than a subscription?</h2>
      <p>
        Usually, yes, if you keep the same version for years. A $199 licence costs less than our yearly plan before the end of the second year, and a $349 licence does before the end of the third. If you run one simple booth and don&apos;t need new features, buying once is a sensible choice, and we&apos;d rather say so.
      </p>
      <p>
        What you give up is what happens later. Check how long updates last, because a Windows update or a new camera can leave an old version behind. Check what online sharing costs too. A subscription folds those in, and you can stop paying when you stop working.
      </p>

      <h2>Monthly or yearly?</h2>
      <p>
        Pay monthly only if you&apos;re testing the business or working a short season. On DSLR Snap, $30 a month comes to $360 over a year, against $168 paid yearly. The yearly plan is cheaper once you need the booth for six months or more. On LumaBooth, $49.99 a month passes the $204 yearly price in the fifth month.
      </p>

      <h2>The extras that change the real price</h2>
      <p>The price on the front page is rarely the whole story. Before you buy, ask about these:</p>
      <ul>
        <li><strong>Computers.</strong> A second booth, or a spare laptop for emergencies, may need its own licence. DSLR Snap and LumaBooth both cover two. With us, each extra computer is {EXTRA_COMPUTER.yearly}.</li>
        <li><strong>QR downloads.</strong> If guests expect the photo on their phone, check that the online gallery is included, and what the bigger gallery plans cost.</li>
        <li><strong>Charges per photo.</strong> AI features often cost money each time. LumaBooth, for example, lists AI portraits at $0.10 each after the first 20. AI background removal in DSLR Snap runs on your own computer, so it has no charge per photo.</li>
        <li><strong>Booth types.</strong> Check whether green screen, 360 video and the video guestbook are in the plan you&apos;re looking at. If you offer <Link href="/solutions/360-photo-booth-software">360 spins</Link> (in beta) as well as prints, one plan for both saves paying twice.</li>
        <li><strong>Updates and support.</strong> Find out how long they last and what renewing costs.</li>
      </ul>

      <h2>What about free photo booth software?</h2>
      <p>
        Free is fine for a party at home with a webcam. For paid events, look closely at what is limited. Trials often put a watermark on photos, and ours does as well: every booth feature works for 14 days, then new sessions stop until you choose a plan, and cloud QR sharing starts with a paid plan. There&apos;s more in our guide to the <Link href="/solutions/free-photo-booth-software">free trial</Link>.
      </p>

      <h2>When DSLR Snap is the wrong choice</h2>
      <p>
        DSLR Snap runs on Windows only. It works with Canon cameras and with Nikon Z cameras in beta, and it prints on DNP dye-sub printers. If you use a Sony camera, an iPad or a printer from another brand, choose something else for now. If you already own dslrBooth and it does what you need, there&apos;s little reason to switch in the middle of a season. Our <Link href="/compare/dslrbooth">side-by-side comparison</Link> covers the rest.
      </p>

      <h2>How to decide in an afternoon</h2>
      <ol>
        <li>Write down your camera, your printer and the booth types you sell. Cross off anything that doesn&apos;t support all three.</li>
        <li>Work out the price for three years, including a second computer and online sharing.</li>
        <li>Install the trials of the two that are left, on the computer you&apos;ll take to events.</li>
        <li>Run 20 sessions in a row with your real camera and printer. Then pull the camera cable out, plug it back in and see how each one recovers.</li>
      </ol>
      <p>
        That last test tells you more than any price list. Software that saves you $100 a year isn&apos;t cheaper if it stops during a wedding.
      </p>
    </>
  ),
  faq: [
    {
      q: "What is the cheapest photo booth software for a DSLR?",
      a: "Of the four compared here, Sparkbooth DSLR 7 costs least over three years, at $199 once. Among the subscriptions, DSLR Snap costs $168 a year and LumaBooth for Windows $204 a year. Prices were checked on 25 December 2026.",
    },
    {
      q: "Can I use one licence on two booths?",
      a: "It depends on the software. DSLR Snap covers two booth computers on every plan, and LumaBooth's plan includes two devices. For a one-off licence, check the terms before you buy.",
    },
    {
      q: "Do I need to pay for software before my first event?",
      a: "Not to practise. Use a free trial to set up your templates, camera and printer, then choose a plan before the event so that guests' photos have no watermark.",
    },
  ],
};
