import Link from "next/link";
import type { Post } from "@/lib/blog";

/** The same starting points as the app's built-in settings (PRESETS in src/shared/exposure.ts). */
const SETTINGS = [
  { place: "Most indoor events", iso: "400", aperture: "f/5.6", shutter: "1/125" },
  { place: "Bright room, white walls", iso: "200", aperture: "f/8", shutter: "1/160" },
  { place: "Dark venue, party lighting", iso: "800", aperture: "f/5.6", shutter: "1/60" },
  { place: "Outdoors in shade or cloud", iso: "100", aperture: "f/8", shutter: "1/200" },
];

export const dslrPhotoBoothCameraSettings: Post = {
  slug: "dslr-photo-booth-camera-settings",
  title: "DSLR Photo Booth Camera Settings That Work With Flash",
  description:
    "Start at ISO 400, f/5.6 and 1/125 in manual mode with flash. DSLR photo booth settings for four kinds of venue, plus fixes for dark, blurry or banded photos.",
  published: "2026-12-27",
  updated: "2026-12-27",
  intro:
    "For most indoor events with a flash, start in manual mode at ISO 400, f/5.6 and 1/125, with white balance set to Flash. Take a test shot, set the brightness with the flash power first, then leave everything alone for the night.",
  body: (
    <>
      <p>
        These numbers are a starting point. Your flash, its distance from the guests and the room all change the result, so the test shot matters more than any table. The advice works with any booth software. Where we mention DSLR Snap, that&apos;s ours.
      </p>

      <h2>Photo booth camera settings by venue</h2>
      <div className="overflow-x-auto rounded-card border border-line">
        <table className="w-full min-w-[480px] text-left text-sm">
          <thead className="bg-surface-2 text-fg">
            <tr>
              <th scope="col" className="p-4 font-semibold">Venue</th>
              <th scope="col" className="p-4 font-semibold">ISO</th>
              <th scope="col" className="p-4 font-semibold">Aperture</th>
              <th scope="col" className="p-4 font-semibold">Shutter</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {SETTINGS.map((s) => (
              <tr key={s.place}>
                <th scope="row" className="p-4 font-medium text-fg">{s.place}</th>
                <td className="p-4">{s.iso}</td>
                <td className="p-4">{s.aperture}</td>
                <td className="p-4">{s.shutter}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        All four assume a flash, with white balance on Flash. They are the built-in settings in DSLR Snap. Other booth software makers land close by: <a href="https://support.fotomaster.com/articles/camera-basics" rel="noopener">Foto Master</a> suggests ISO 200 to 400, f/5.6 to f/8 and 1/125 indoors with flash, and <a href="https://darkroomsoftware.com/camera-settings-every-photo-booth-operator-should-know/" rel="noopener">Darkroom</a> starts at ISO 100, f/8 and 1/125 with studio strobes. A powerful strobe lets you use a lower ISO than a small flash does.
      </p>

      <h2>What each setting does in a booth</h2>
      <h3>Mode: manual</h3>
      <p>
        In an automatic mode the camera measures every scene again. A white dress and a black suit then come out at different brightness, and so do the strips. In manual, the photos stay consistent because the distance and the light stay the same.
      </p>
      <h3>Aperture: f/5.6 to f/8</h3>
      <p>
        A low number such as f/2.8 blurs the background, but it also blurs the friend standing at the back. Between f/5.6 and f/8, more of a group stays sharp from front to back. Go towards f/8 for big groups.
      </p>
      <h3>Shutter: 1/60 to 1/200</h3>
      <p>
        The flash is so brief that it does most of the work of freezing people. The shutter mainly decides how much of the room&apos;s own light you keep. Slower shows more of the party lights, but bright room light can then leave a soft trail around anyone who moves. Faster gives a cleaner, darker background.
      </p>
      <h3>ISO: as low as the flash allows</h3>
      <p>
        Raising ISO brightens the flash and the room together, and adds grain. If photos are dark, try more flash power first. If the flash is already near full power and slow to recharge between shots, raise the ISO instead.
      </p>
      <h3>White balance: Flash, not Auto</h3>
      <p>
        Auto can shift from one photo to the next as clothes and backdrops change. A fixed Flash setting keeps skin tones steady across a strip. If your light is a continuous LED or ring light, match its colour temperature or set a custom white balance.
      </p>

      <h2>Set it up at the venue in five minutes</h2>
      <ol>
        <li>Put the booth, backdrop and flash where they&apos;ll stay. Moving the flash later changes the brightness.</li>
        <li>Turn the dial to M, choose JPEG, turn off auto power off, and pick the closest row in the table.</li>
        <li>Stand someone where guests will stand and take a test shot. Look at the face, not the backdrop.</li>
        <li>Change the flash power until the skin looks right. Use ISO for what&apos;s left.</li>
        <li>Fill the frame with as many people as you expect, and zoom in to check that the back row is sharp.</li>
        <li>Print one. A print can look darker than a bright screen.</li>
        <li>Save the settings and write down the flash power, so the next event in that room starts from there.</li>
      </ol>

      <h2>Fixing the common problems</h2>
      <h3>A dark band across the photo</h3>
      <p>
        The shutter is faster than the camera can sync with the flash. The limit depends on the camera: <a href="https://www.canon.co.uk/cameras/eos-r100/specifications/" rel="noopener">Canon lists 1/250 for the EOS R100</a>, for example. Look for &quot;X-sync&quot; in your manual, and drop to 1/125 if you&apos;re not sure.
      </p>
      <h3>The live view is dark but the photos are fine</h3>
      <p>
        The camera is previewing your settings without the flash. Many cameras let you turn this off, under a name like <a href="https://community.usa.canon.com/t5/EOS-DSLR-Mirrorless-Cameras/Live-viewfinder-too-dark-when-using-off-camera-flash/m-p/505160" rel="noopener">exposure simulation or display simulation</a>. Judge brightness from a test shot, never from live view.
      </p>
      <h3>Faces are pure white</h3>
      <p>
        There&apos;s too much flash. Turn its power down, or lower the ISO. Check the people closest to the light, because they burn out first.
      </p>
      <h3>Guests are blurry</h3>
      <p>
        If one person is sharp and another isn&apos;t, use a higher f-number. If everyone is soft, check that the lens is on autofocus and that there&apos;s enough light on the guests for it to focus. If there are trails around moving people, use a faster shutter, up to your sync limit.
      </p>
      <h3>The flash doesn&apos;t fire at all</h3>
      <p>
        Check the batteries, then the trigger. Some entry-level Canon cameras, starting with the <a href="https://fstoppers.com/gear/canon-removes-universal-hot-shoe-pin-its-latest-release-361330" rel="noopener">EOS 200D Mark II</a>, have no centre pin on the hot shoe, so some third-party flashes and triggers won&apos;t work on them. Confirm that yours supports your exact camera before you buy.
      </p>

      <h2>Doing this in DSLR Snap</h2>
      <p>
        The four rows above are built in, and you change ISO, aperture and shutter from the booth screen. A test shot comes back with a histogram and a plain message: too dark, too bright or good. Shutter speeds above 1/200 aren&apos;t offered, to avoid the dark band. Save the result under your own name and it&apos;s there for the next event. The steps are in the <Link href="/guide#exposure">user guide</Link>.
      </p>
      <p>
        The limits: DSLR Snap can&apos;t change your flash power, so you still set that on the flash itself. On Nikon Z cameras, which are in beta, you set white balance on the camera. It runs on Windows only, and it doesn&apos;t control Sony cameras yet. The <Link href="/solutions/dslr-photo-booth-software">DSLR photo booth software page</Link> lists what works today.
      </p>
      <p>
        You can try all of this on your own camera with the <Link href="/solutions/free-photo-booth-software">free 14-day trial</Link>. Do it at home with your real flash before you do it at a wedding.
      </p>
    </>
  ),
  faq: [
    {
      q: "What shutter speed should a photo booth use?",
      a: "1/125 is a safe start with flash. Go down to about 1/60 to keep more of the room light, or up to your camera's flash sync speed for a darker background. Faster than that leaves a dark band across the photo.",
    },
    {
      q: "Should a photo booth shoot RAW or JPEG?",
      a: "JPEG. The files are smaller, so they reach the computer sooner, and guests want the print straight away. Get the exposure right with a test shot, because a JPEG leaves less room to fix it later.",
    },
    {
      q: "Can I run a DSLR photo booth without a flash?",
      a: "You can, with a strong continuous light. Without either, you need a high ISO and a slow shutter, which means grain and blur. Foto Master suggests ISO 800 to 1600, f/2.8 to f/4 and 1/60 to 1/125 indoors without flash.",
    },
  ],
};
