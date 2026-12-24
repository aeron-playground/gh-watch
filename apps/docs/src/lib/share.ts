// The picture of a page in a chat app. scripts/share-pictures.mjs makes them from the built site.
const HOME = { file: "home.png", alt: "The gh-watch panel under an Omarchy bar, with new pull requests of the repos you watch." };
const LESSONS = { file: "lessons.png", alt: "Learn git by doing it: commits as dots, on GitHub's branch and on your own." };
const BOOK = { file: "book.png", alt: "The git book: a command, what git answers, and a picture of the commits after it." };
const CONTRIBUTE = { file: "contribute.png", alt: "How a change gets into Git: steps that go up from your laptop to the mailing list, seen, next, master and the release." };

export const shareOf = (path: string): typeof HOME => (path.includes("/learn/contribute/") ? CONTRIBUTE : path.includes("/learn/git/") ? BOOK : path.includes("/learn/") ? LESSONS : HOME);
