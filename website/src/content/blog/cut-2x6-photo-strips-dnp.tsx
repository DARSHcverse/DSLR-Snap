import Link from "next/link";
import type { Post } from "@/lib/blog";

export const cut2x6PhotoStripsDnp: Post = {
  slug: "cut-2x6-photo-strips-dnp",
  title: "How to Cut 2×6 Photo Strips on a DNP DS-RX1HS",
  description:
    "Turn on 2 inch cut in the DNP driver and print two strips on one 4×6 sheet. How to set it up on Windows, keep 4×6 prints whole and fix strips that won't cut.",
  published: "2026-12-28",
  updated: "2026-12-28",
  intro:
    "Open the printer's Printing Preferences in Windows, go to Advanced, keep the paper size at 4×6 and switch on “2 inch cut”. The printer then cuts every 4×6 sheet down the middle into two 2×6 strips, so your software must put two strips side by side on each sheet.",
  body: (
    <>
      <p>
        The catch is the word &quot;every&quot;. The setting belongs to the printer in Windows, not to one photo, so your next 4×6 print is cut in half too. The fix is to add the printer to Windows twice, and it&apos;s worth doing before your first event.
      </p>

      <h2>Turn on the 2 inch cut</h2>
      <ol>
        <li>Install DNP&apos;s own Windows driver for your printer. Connect the printer by USB and switch it on.</li>
        <li>Open <strong>Devices and Printers</strong>, right-click the printer and choose <strong>Printing Preferences</strong>.</li>
        <li>On the <strong>Layout</strong> tab, press <strong>Advanced</strong>.</li>
        <li>Set <strong>Paper Size</strong> to <strong>PR (4x6)</strong>.</li>
        <li>Under <strong>Printer Features</strong>, set <strong>2 inch cut</strong> to <strong>Enable</strong>.</li>
        <li>Press OK until every window is closed, then print a test strip.</li>
      </ol>
      <p>
        Those menu names come from <a href="https://imagingspectrum.com/blogs/blog/how-to-print-2x6-photo-booth-strips-with-a-dnp-ds40-or-dnp-rx1-photo-printer" rel="noopener">Imaging Spectrum&apos;s guide</a> to the DS40 and RX1. Driver versions differ, so yours may word them slightly differently.
      </p>

      <h2>Keep strips and 4×6 prints apart</h2>
      <p>
        If you sell both sizes, changing the setting between events is easy to forget. Windows lets you add the same printer a second time, and each entry keeps its own settings. One always cuts and the other never does.
      </p>
      <ol>
        <li>In Devices and Printers, choose <strong>Add a printer</strong>, then add a local printer with manual settings.</li>
        <li>Pick the USB port the printer already uses, and the driver that&apos;s already installed.</li>
        <li>Give it a name you can&apos;t mix up, such as &quot;RX1HS strips&quot;.</li>
        <li>Turn on the 2 inch cut for that entry only. Check that it&apos;s off on the original.</li>
        <li>Send strips to one and 4×6 prints to the other from your booth software.</li>
      </ol>
      <p>
        <a href="https://support.fotomaster.com/articles/enabling-2-inch-cut-printer-setting" rel="noopener">Foto Master&apos;s help page</a> describes the same method. Windows may show both entries under one icon. If so, right-click it and look for both names in the Printing Preferences menu.
      </p>

      <h2>How to lay out the design</h2>
      <p>
        The printer never prints a single strip. It prints one 4×6 sheet and cuts it, so each session gives you at least two strips. Most booth software repeats the same strip on both sides. If yours doesn&apos;t, place the two strips side by side on a 4×6 design yourself.
      </p>
      <p>
        Keep faces, names and dates away from every edge, including the edge where the cut falls. The sheet is printed slightly oversized and trimmed, and a thin border shows up even a small shift. Plain colour or a pattern that runs across the cut hides it.
      </p>

      <h2>Fix strips that go wrong</h2>
      <h3>The strips come out joined together</h3>
      <p>
        The job went to an entry with the cut switched off. Check which printer your software uses, then open Printing Preferences for that exact entry. After a driver update or a move to another USB port, look again, because Windows may have added a new entry with the default settings.
      </p>
      <h3>4×6 prints are cut in half</h3>
      <p>
        It&apos;s the same problem the other way round. The cut is on for the entry that prints your 4×6 photos.
      </p>
      <h3>The cut is off centre</h3>
      <p>
        First check that the design itself is centred on each half. Next, check your software&apos;s bleed setting, which enlarges the print a little. If the design is right, <a href="https://support.darkroomsoftware.com/portal/en/kb/articles/my-photo-strips-are-off-center" rel="noopener">Darkroom&apos;s support page</a> says the DNP driver has a Fine Adjust section that moves the image up, down or sideways. Change it in small steps, with a test print after each one, and check again when you open a different batch of paper.
      </p>
      <h3>One design is stretched across both strips</h3>
      <p>
        The software sent a normal 4×6 photo to the strip printer. Choose a 2×6 template in the event, not only a different printer.
      </p>

      <h2>Do strips use less paper?</h2>
      <p>
        Two strips use the same paper and ribbon as one 4×6 print. A 4×6 roll for the DS-RX1HS is <a href="https://imagingspectrum.com/dnp-ds-rx1hs-photo-printer.html" rel="noopener">listed at 700 prints</a>, which makes 1,400 strips. That&apos;s 700 sessions if each group gets one pair, and half that if every group asks for two pairs.
      </p>
      <p>
        So strips aren&apos;t cheaper per session. Choose them because guests can take one each or stick one in a guest book. Choose 4×6 when groups are large, because faces are small on a strip.
      </p>

      <h2>Setting it up in DSLR Snap</h2>
      <p>
        We make DSLR Snap, so here&apos;s how it handles this. Under Printer &amp; devices, <strong>Set up automatic 2×6 cutting</strong> adds the second printer entry for you. Where the driver allows it, the app switches the cut on as well. Where it doesn&apos;t, the DNP settings open and you turn on 2inch cut once by hand. After that, each event prints as 4×6 or 2×6, and the right entry is chosen from its template. The <Link href="/guide#printer">user guide</Link> has every step.
      </p>
      <p>
        There are limits. It runs on Windows only and prints on DNP dye-sub printers, so it&apos;s no help with a Citizen or Mitsubishi printer. You also need to run the <strong>Test print 2×6</strong> button on your own printer before an event, as you would with any booth software.
      </p>
      <p>
        You can check all of it with your own printer in the <Link href="/solutions/free-photo-booth-software">free 14-day trial</Link>. If you&apos;re still choosing a camera setup, see what the <Link href="/solutions/dslr-photo-booth-software">DSLR booth software</Link> supports first.
      </p>
    </>
  ),
  faq: [
    {
      q: "Do I need special 2×6 paper for a DNP DS-RX1HS?",
      a: "No. Strips print on the normal 4×6 roll, and the printer cuts each sheet in two. Perforated 4×6 paper is also sold, but you don't need it for strips the printer cuts.",
    },
    {
      q: "Can I print just one strip?",
      a: "Not on its own. The printer makes a whole 4×6 sheet and cuts it, so strips come in pairs. You can use the second strip as the guest book copy.",
    },
    {
      q: "Can I print 4×6 photos and 2×6 strips at the same event?",
      a: "The printer can, because both use the same 4×6 roll. Set up two entries in Windows, one with the 2 inch cut on and one with it off. Whether you can offer both during one event depends on your booth software.",
    },
  ],
};
