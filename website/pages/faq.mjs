/**
 * Questions. Every answer here should be defensible from the code.
 */
export default {
  path: 'faq.html',
  kicker: 'Reference',
  title: 'Questions',
  lede: 'The ones that get asked most, answered with what the app actually does rather than what it is trying to do.',
  blocks: [
    { t: 'h2', text: 'What is Parley, in one sentence?' },
    { t: 'p', text: 'A desktop workspace for the AI models you already have — a local GGUF file on your own machine, or your own provider key — with one connected folder, saved personalities, and an Android companion that can ring your phone.' },

    { t: 'h2', text: 'Does anything leave my computer?' },
    { t: 'p', text: 'Not for a local model. A local model runs on your hardware and the conversation never touches a network. When you use a cloud provider, your messages go to that provider under your own key, and the app tells you which one before you send.' },
    { t: 'p', text: 'The pairing check, the update check and the relay are the only traffic the app makes on its own, and the first two can be ignored or blocked without breaking anything.' },
    { t: 'note', text: 'A paired phone can read the chats you open to it. Pairing is a trust decision, not a permission dialog: see <a href="pairing.html">Pairing</a>.' },

    { t: 'h2', text: 'Is the phone call a real phone call?' },
    { t: 'p', text: 'No, and it never claims to be. The computer asks the phone to ring, the phone shows a call screen, and then the two take turns: you speak, the phone transcribes it on-device, sends the text, and reads the answer back aloud.' },
    { t: 'p', text: 'It is not a cellular call, it cannot dial a number, it will not work with the phone switched off, and it is not an emergency service. It is a voice interface to your own computer over the connection you paired.' },
    { t: 'note', kind: 'caution', text: '<strong>Speech is turn-based.</strong> Each turn is a transcript round trip, so there is a pause between you finishing and the answer starting. That is a design limit of using the platform recogniser and synthesiser, not a bug that a future update will silently fix.' },

    { t: 'h2', text: 'Will it run on my machine?' },
    { t: 'p', text: 'The desktop app is a Tauri build: a Windows executable around a Rust core with a web view. A machine that runs a modern browser will run the app; whether it will run a <em>model</em> is a separate question, answered by model size against your RAM. A 7B model at 4-bit wants roughly 5 GB of free memory.' },
    { t: 'table', caption: 'Rough guidance, not a benchmark. Free RAM before loading a model.', head: ['Model size at 4-bit', 'Free RAM needed', 'What to expect'], numeric: [], rows: [
      ['3B', '~2.5 GB', 'Answers fast; weaker at code and long reasoning'],
      ['7B', '~5 GB', 'The practical default for a laptop'],
      ['13B', '~9 GB', 'Noticeably better prose, slower to first token'],
      ['30B+', '~20 GB', 'Feels like a cloud model; wants a desktop GPU'],
    ] },

    { t: 'h2', text: 'Why does the first answer take so long?' },
    { t: 'p', text: 'A local model has to be loaded into memory before it generates anything, and the first token of a conversation also pays for processing the whole prompt. Subsequent messages reuse that work. On a laptop, expect several seconds before the first word and then a steady stream after it.' },

    { t: 'h2', text: 'Can I use it offline?' },
    { t: 'p', text: 'Yes, with a local model, a downloaded personality set and the workspace folder — none of that needs a network. The phone pairing needs the two devices to reach each other: the same Wi-Fi on the LAN, or a relay you run yourself.' },

    { t: 'h2', text: 'What happens to my chats if I uninstall it?' },
    { t: 'p', text: 'They are stored on disk in the app\'s data directory and are not uploaded anywhere. Uninstalling removes them with the app. Export anything you want to keep first.' },

    { t: 'h2', text: 'Does it work with any provider?' },
    { t: 'p', text: 'Local GGUF models through llama.cpp, plus the providers listed on <a href="providers.html">Models</a>. Each needs its own key, entered in the app and stored locally; nothing is routed through a Parley server, because there is not one.' },

    { t: 'h2', text: 'Is this finished?' },
    { t: 'p', text: 'No. It is a working app with unfinished edges, and <a href="status.html">Status</a> lists the ones known about rather than waiting for you to find them.' },
  ],
};
