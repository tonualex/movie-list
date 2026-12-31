# Movie List

One link per movie for a WhatsApp group. People add their own name, pay by Bizum and mark it as paid. The organiser checks the money and copies the list back to WhatsApp.

The site does not touch any money and cannot see Bizum payments. "Paid" is what the person says. "Received" is what the organiser confirmed.

## Turn on sharing (once, about 5 minutes)

Until this is done the site runs in practice mode, and lists stay on one phone.

Open `setup.html` on the site and follow the steps. It copies `backend.js` with your organiser code filled in, and works on a phone. The script makes its own private Google Sheet, "Movie List data", when the first list is created.

Then put the web app address (it ends in `/exec`) into `const API = ''` in `index.html`. Never put the organiser code in this repository, because it is public.

If you change the script later, use **Deploy > Manage deployments > Edit > New version**, so the address stays the same.

## Good to know

- Anyone with a movie's link can see its names, who has paid and the Bizum number, as in the WhatsApp group.
- People can only change entries added from their own phone and browser. The organiser can change any entry.
- The private organiser link gives full control of one movie. A lost link can be rebuilt from the sheet: `#<id>.<key>` after the site address.
- "Got it" in the organiser’s list means the money arrived.
- Everything is in the Google Sheet. Delete old rows there when a movie is over.

## Files

- `index.html`: the page
- `whatsapp.js`: reads and writes the WhatsApp messages
- `setup.html`: the setup steps
- `backend.js`: the rules and the Google Sheet storage
- `node --test`: runs the tests
