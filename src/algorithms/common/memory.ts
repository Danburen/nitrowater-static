class ListNode<K, V> {
    key: K;
    value: V;
    prev: ListNode<K, V> | null = null;
    next: ListNode<K, V> | null = null;

    constructor(key: K, value: V) {
        this.key = key;
        this.value = value;
    }
}

export class LRUCacheLinked<K, V> {
    private map = new Map<K, ListNode<K, V>>();
    private head = new ListNode<K, V>(null as any, null as any);
    private tail = new ListNode<K, V>(null as any, null as any);

    private readonly capacity: number;

    constructor(capacity: number) {
        this.capacity = capacity;
        this.head.next = this.tail;
        this.tail.prev = this.head;
    }

    public get(key: K): V | undefined {
        const node = this.map.get(key);
        if(!node) return undefined;
        // insert the node to head
        this.remove(node);
        this.addToHead(node);
        return node.value;
    }

    public get size(): number {
        return this.map.size;
    }

    public clear(): void {
        this.map.clear();
        this.head.next = this.tail;
        this.tail.prev = this.head;
    }

    public set(key: K, value: V): void {
        const existing = this.map.get(key);
        if (existing){
           existing.value = value;
           this.remove(existing);
           this.addToHead(existing);
           return;
        }
        // full, abandon latest node
        if(this.map.size >= this.capacity){
            const last = this.tail.prev!;
            this.remove(last);
            this.map.delete(last.key);
        }
        const node = new ListNode(key, value);
        this.map.set(key, node);
        this.addToHead(node);
    }

    private remove(node: ListNode<K, V>) {
        node.prev!.next = node.next;
        node.next!.prev = node.prev;
    }

    private addToHead(node: ListNode<K, V>) {
        node.next = this.head.next;
        node.prev = this.head;
        this.head.next!.prev = node;
        this.head.next = node;
    }
}