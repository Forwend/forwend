package httpio

import (
	"container/list"
	"strings"
	"sync"
)

type cacheEntry struct {
	key  string
	data []byte
}

// ByteCache is a byte-bounded LRU cache for rendered HTTP payloads (PDFs, store logos).
type ByteCache struct {
	mu       sync.Mutex
	maxBytes int
	size     int
	order    *list.List
	entries  map[string]*list.Element
}

func NewByteCache(maxBytes int) *ByteCache {
	return &ByteCache{maxBytes: maxBytes, order: list.New(), entries: make(map[string]*list.Element)}
}

func (c *ByteCache) Get(key string) ([]byte, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	el, ok := c.entries[key]
	if !ok {
		return nil, false
	}
	c.order.MoveToFront(el)
	return el.Value.(*cacheEntry).data, true
}

func (c *ByteCache) Put(key string, data []byte) {
	if len(data) == 0 || len(data) > c.maxBytes {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if el, ok := c.entries[key]; ok {
		entry := el.Value.(*cacheEntry)
		c.size += len(data) - len(entry.data)
		entry.data = data
		c.order.MoveToFront(el)
	} else {
		el := c.order.PushFront(&cacheEntry{key: key, data: data})
		c.entries[key] = el
		c.size += len(data)
	}
	for c.size > c.maxBytes {
		back := c.order.Back()
		if back == nil {
			break
		}
		entry := back.Value.(*cacheEntry)
		c.order.Remove(back)
		delete(c.entries, entry.key)
		c.size -= len(entry.data)
	}
}

// IfNoneMatch reports whether header matches etag under RFC 7232 weak comparison.
func IfNoneMatch(header, etag string) bool {
	s := strings.TrimSpace(header)
	if s == "" {
		return false
	}
	if s == "*" {
		return true
	}
	want := strings.TrimPrefix(etag, "W/")
	for s != "" {
		s = strings.TrimLeft(s, " \t,")
		if s == "" {
			break
		}
		if s[0] == '*' {
			return true
		}
		if strings.HasPrefix(s, "W/") {
			s = s[2:]
		}
		if len(s) == 0 || s[0] != '"' {
			break
		}
		end := strings.IndexByte(s[1:], '"')
		if end < 0 {
			break
		}
		if s[:end+2] == want {
			return true
		}
		s = s[end+2:]
	}
	return false
}
