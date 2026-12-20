// Serializes refresh work: a request that arrives while a scan is already
// running is replayed once after it finishes instead of being dropped.
export class RefreshGate {
    private running = false;
    private pending = false;

    constructor(private readonly task: () => Promise<void>) {}

    async request(): Promise<void> {
        if (this.running) {
            this.pending = true;
            return;
        }
        this.running = true;
        try {
            await this.task();
        } finally {
            this.running = false;
            if (this.pending) {
                this.pending = false;
                void this.request();
            }
        }
    }
}
