// Voices a whole replay ahead of time, so playback never waits for the voice server. It voices exactly what the board
// will play (spoken lines, and the thoughts it plays out with the current setting), in playback order from wherever
// playback is, and only a couple at a time, so the line about to play is never stuck behind a long queue. Lines voiced
// by normal playback count too.

export class VoicePreloader {
	/**
	 * @param audio AudioManager
	 * @param board BoardView (its lineOf() says what it will voice)
	 * @param events () => every event of the game, in order
	 * @param onChange called whenever progress changes
	 */
	constructor({ audio, board, events, onChange }) {
		this.audio = audio;
		this.board = board;
		this.events = events;
		this.onChange = onChange;
		/** [{ index (into events), seq, text, speakerId, tone, delivery, aside, key, ready, characters }] in order */
		this.lines = [];
		/** The server's answer: { provider, label, billed, available, reason } */
		this.provider = null;
		this.todo = [];
		this.finished = [];
		this.running = false;
		this.error = null;
		/** Bumped when the lines change (provider, thoughts setting), so a run for the old ones stops */
		this.generation = 0;
		this.onClip = key => {
			const line = this.lines.find(l => l.key === key && !l.ready);
			if (!line) return;
			line.ready = true;
			this.onChange();
		};
		audio.onClip = this.onClip;
	}

	get ready() {
		return this.lines.filter(l => l.ready).length;
	}

	get missing() {
		return this.lines.filter(l => !l.ready);
	}

	/** Collect the lines again and ask the server which are voiced already (cheap: it only checks its cache) */
	async refresh() {
		const generation = ++this.generation;
		this.running = false;
		this.error = null;
		// Whether thoughts get voiced depends on the provider, so its details come first
		await this.audio.ready;
		if (generation !== this.generation) return;
		this.lines = [];
		this.events().forEach((event, index) => {
			const line = this.board.lineOf(event);
			if (line) this.lines.push({ index, seq: event.seq, ...line, key: this.audio.request(line.text, line.speakerId, line).key, ready: false, characters: line.text.length });
		});
		this.onChange();
		if (!this.lines.length || !this.audio.info) return;
		try {
			const status = await this.audio.status(this.lines);
			if (generation !== this.generation) return;
			const { lines, ...provider } = status;
			this.provider = provider;
			lines.forEach((s, i) => {
				this.lines[i].ready ||= s.cached;
				this.lines[i].characters = s.characters;
			});
		} catch (err) {
			// A server from before preloading existed: say nothing
			this.provider = null;
		}
		this.onChange();
	}

	/** Voice everything that isn't yet: from `seq` to the end first, then the part before it */
	async start(seq) {
		if (this.running) return;
		const generation = this.generation;
		this.running = true;
		this.error = null;
		this.todo = this.missing;
		this.refocus(seq);
		/** When each line made by this run finished, for the time left */
		this.finished = [];
		this.onChange();
		const worker = async () => {
			while (this.running && generation === this.generation && this.todo.length) {
				const line = this.todo.shift();
				if (line.ready) continue;
				try {
					const clip = await this.audio.clip(line.text, line.speakerId, line);
					line.ready = true;
					this.finished.push(performance.now());
					// The audio itself too, so it's in the browser's cache when it plays
					fetch(clip.url).catch(() => {});
				} catch (err) {
					this.error = err.message;
					this.running = false;
				}
				this.onChange();
			}
		};
		// A local GPU makes one line at a time: one in the works and one queued keeps it busy without crowding out
		// the line about to play. A cloud API can take a few at once.
		await Promise.all(Array.from({ length: this.provider?.billed ? 3 : 2 }, worker));
		if (generation === this.generation) this.running = false;
		this.onChange();
	}

	stop() {
		this.running = false;
		this.onChange();
	}

	/** Leaving the replay: stop, and let go of the shared audio player */
	dispose() {
		this.running = false;
		this.generation++;
		if (this.audio.onClip === this.onClip) this.audio.onClip = null;
	}

	/** Playback moved (a jump): voice from there first */
	refocus(seq) {
		this.todo.sort((a, b) => Number(a.seq < seq) - Number(b.seq < seq) || a.seq - b.seq);
	}

	/** Seconds left at the pace of the last few lines, once there's a pace to go by */
	get secondsLeft() {
		const recent = this.finished.slice(-10);
		if (!this.running || recent.length < 3) return null;
		const perLine = (recent.at(-1) - recent[0]) / (recent.length - 1);
		return Math.round((this.missing.length * perLine) / 1000);
	}
}
