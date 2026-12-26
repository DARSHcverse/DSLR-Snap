import Link from "next/link";
import type { Post } from "@/lib/blog";

/**
 * Other makers' camera support comes from their own pages, linked in the post. Re-check it, and the
 * date in the text, before changing `updated`. The video lengths follow rampPlan() in the app's
 * src/main/video/ffmpeg.ts (4× slower at 120 fps, 6× at 240 fps).
 */
const OPTIONS = [
  { name: "DSLR Snap", runs: "Windows 10 or 11", camera: "GoPro HERO9 to HERO12, by USB" },
  { name: "LumaBooth for Windows (was dslrBooth)", runs: "Windows 10 or 11", camera: "GoPro Hero 5 to 11; Canon, Nikon or Sony cameras" },
  { name: "LumaBooth for Apple", runs: "iPhone, iPad or Mac", camera: "The device's own camera; Canon, Nikon or Sony cameras" },
  { name: "Touchpix", runs: "Apple, Android, Windows and more", camera: "Phone cameras; GoPro 7 to 13; Canon, Nikon or Sony cameras" },
];

export const softwareFor360PhotoBooth: Post = {
  slug: "software-for-360-photo-booth",
  title: "What Software Do You Need for a 360 Photo Booth?",
  description:
    "A 360 photo booth needs software that starts the camera, adds slow motion, your overlay and music, then shares the video. Here is how to choose it.",
  published: "2026-12-26",
  updated: "2026-12-26",
  intro:
    "You need one program that starts the camera, makes the slow-motion edit, adds your overlay and music, and gives the guest their video. Choose it by the camera you own first, because each program supports a different list of cameras.",
  body: (
    <>
      <p>
        We make DSLR Snap, which has a 360 mode for GoPro cameras, so we have a side in this. This guide covers what the software has to do, which cameras work with what, and when you should pick something other than ours.
      </p>

      <h2>What 360 photo booth software does</h2>
      <p>
        The spinner only turns the arm. The rest happens in the software, in about this order:
      </p>
      <ol>
        <li><strong>Starts and stops the camera.</strong> The camera is moving on an arm, so nobody can press its button. The software starts recording and stops after a set time.</li>
        <li><strong>Collects the clip.</strong> It copies the video from the camera to the computer, by cable or wirelessly.</li>
        <li><strong>Makes the edit.</strong> Normal speed, then slow motion, then normal again is the usual look. This is called a speed ramp.</li>
        <li><strong>Adds the branding.</strong> An overlay frame with the names or logo, and a music track.</li>
        <li><strong>Shares it.</strong> Most guests expect a QR code that puts the video on their phone.</li>
      </ol>
      <p>
        You could do all this by hand in a video editor. It works for one video. It doesn&apos;t work with a queue of guests waiting, which is why the automatic edit is the part worth paying for.
      </p>

      <h2>Start with the camera you own</h2>
      <p>
        The easiest expensive mistake is buying software that doesn&apos;t support your camera. These are the cameras each maker lists, checked in December 2026.
      </p>
      <div className="overflow-x-auto rounded-card border border-line">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="bg-surface-2 text-fg">
            <tr>
              <th scope="col" className="p-4 font-semibold">Software</th>
              <th scope="col" className="p-4 font-semibold">Runs on</th>
              <th scope="col" className="p-4 font-semibold">Cameras listed</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {OPTIONS.map((o) => (
              <tr key={o.name}>
                <th scope="row" className="p-4 font-medium text-fg">{o.name}</th>
                <td className="p-4">{o.runs}</td>
                <td className="p-4">{o.camera}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Sources: <a href="https://dslrbooth.com/360" rel="noopener">LumaBooth 360</a>, <a href="https://touchpix.com/" rel="noopener">Touchpix</a> and our own <Link href="/solutions/360-photo-booth-software">360 booth page</Link>. Touchpix lists cameras for the whole app rather than for 360 alone, so ask before you buy it for a GoPro or DSLR. Lists change with new models too, so check yours before you pay.
      </p>

      <h2>GoPro or phone on the arm?</h2>
      <p>
        A phone is the simplest start. The camera, screen and app are one device, and you may already own it. The catch is that the phone is on the arm, so you need a second screen if guests are to watch and share their video somewhere else.
      </p>
      <p>
        A GoPro is small and built to be knocked about, and the computer stays still beside the platform with a big screen for guests. The catch is one more link in the chain: the camera has to stay connected to the computer. If you use a USB cable, plan its route so the turning arm can&apos;t wind it up or pull it out.
      </p>

      <h2>Check the frame rate and the finished length</h2>
      <p>
        Slow motion needs extra frames. A clip filmed at 30 frames a second turns jerky when you slow it down, so look for 120 or 240.
      </p>
      <p>
        Slow motion also makes the video longer than the spin, which matters when people are queuing. In DSLR Snap, a 10-second spin at 120 frames a second becomes a video of about 24 seconds. At 240 it slows down more and runs to about 33 seconds. Shorter spins keep the queue moving, and short videos are easier to post.
      </p>

      <h2>Five questions to ask before you buy</h2>
      <ul>
        <li><strong>Does it work without internet?</strong> Recording and editing should carry on in a venue with no signal. Sharing by QR code normally needs a connection. In DSLR Snap the videos are made on the booth computer, and uploads wait until you&apos;re back online.</li>
        <li><strong>How do you start a spin?</strong> You&apos;ll be beside the platform watching the guests, not at the screen. A phone remote or foot pedal helps.</li>
        <li><strong>Do you get the original clip?</strong> If the music or frame was wrong, you&apos;ll want to redo the edit. DSLR Snap keeps the original next to the finished video.</li>
        <li><strong>Is 360 in the plan you&apos;re looking at?</strong> Some makers put it on a higher plan. Our guide to <Link href="/blog/photo-booth-software-cost">photo booth software costs</Link> covers the other extras to look for.</li>
        <li><strong>Can the same software run your photo booth?</strong> If you also sell prints, one program means one thing to learn and one bill.</li>
      </ul>
      <p>
        Check the music too. A track you can play at home isn&apos;t always one you can put in a client&apos;s video, and social apps may mute it. Use music you have a licence for.
      </p>

      <h2>When DSLR Snap is the wrong choice for 360</h2>
      <p>
        Our 360 mode works with a GoPro HERO9 to HERO12 on a Windows computer, and nothing else. If you film with a phone, a Canon or Sony camera or a HERO13, choose one of the others above. It doesn&apos;t control the spinner&apos;s motor or its lights, and it can&apos;t start by itself when the arm moves. You start each spin from the screen, a phone or a pedal.
      </p>
      <p>
        DSLR Snap is also still in beta, and 360 is one of its newest parts. Test it with your own GoPro before you take a paid 360 booking.
      </p>

      <h2>Test it before your first event</h2>
      <ol>
        <li>Update the GoPro, charge it, and put in a memory card with plenty of space.</li>
        <li>Put the camera on the arm with the cable fixed as it will be on the night, and turn it slowly by hand first.</li>
        <li>Add a real overlay and music track, then record ten spins in a row. Time how long each guest waits for their video.</li>
        <li>Pull the USB cable out, plug it back in and see whether the camera comes back.</li>
        <li>Turn the Wi-Fi off and do two more.</li>
      </ol>
      <p>
        You can do all of that in our <Link href="/download">free 14-day trial</Link>, with no card needed. Trial videos carry a watermark, and QR sharing through the cloud starts with a paid plan. If the camera and software get through that list without help from you, they&apos;re ready for guests.
      </p>
    </>
  ),
  faq: [
    {
      q: "Can I run a 360 photo booth without a computer?",
      a: "Yes, if you use an app that films with a phone or tablet. LumaBooth and Touchpix both offer one. DSLR Snap needs a Windows 10 or 11 computer and a GoPro HERO9 to HERO12.",
    },
    {
      q: "Do I need the GoPro app as well?",
      a: "Not to run spins in DSLR Snap, which controls the camera over USB. GoPro's own app is still the easy way to keep the camera's firmware up to date.",
    },
    {
      q: "Does 360 photo booth software work without Wi-Fi?",
      a: "It depends on the program, so test it with the Wi-Fi off. DSLR Snap records and edits on the booth computer without internet. The QR download needs a connection, and uploads wait until there is one.",
    },
  ],
};
