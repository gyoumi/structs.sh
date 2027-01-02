# Page C checks

The visualiser pages compile and run the C in
`client/src/visualiser-src/*/c/`, and show it to students. These checks run
that same C, unchanged, on every input up to a size.

```sh
brew install cbmc                    # Ubuntu: the .deb in pre-merge.yml
pnpm run verify:c                    # everything
pnpm run verify:c max_heap sorting   # only checks whose name contains these
```

They also need clang. CI runs them in the `sanity-page-c` job.

## What each covers

| C | How | Covers |
|---|---|---|
| `linear_probing.c`, `quadratic_probing.c`, `double_hashing.c` | CBMC proof | Any sequence of inserts and deletes, with keys 0 to 99 |
| `max_heap.c`, `min_heap.c` | CBMC proof | Insert and pop on any valid heap of up to 15 keys, the page's limit. Rebuild from any 7 keys |
| `bst.c`, `avl.c` | Every case | Every insertion order of up to 7 keys, then every delete, traversal and BST rotation |
| `sorting.c` | Every case | Every array of up to 7 values, ties included, with all five sorts |
| `linked_list.c` | Every case | Every operation at every index, on up to 12 nodes |
| `separate_chaining.c` | Every case | Every order of inserting up to 6 of 8 keys from three buckets, then every insert, search and delete of those keys. The same operations on one chain, in ascending order, at every length up to 10 keys, the most a bucket can have |

[CBMC](https://www.cprover.org/cbmc/) works out whether any input can break an
assertion, read outside an array or overflow. The hash table proof is by
induction: each operation keeps the table valid, starting from an empty one.

The other checks run every case, with clang's address and undefined behaviour
sanitisers. The sorts and trees only compare values, so trying every order
covers any ints.

## What they don't cover

- `malloc` returning NULL, which the pages' C doesn't check for.
- Calls the C says it doesn't support, such as deleting past a list's end.
- Longer inputs than the table says.
- The steps and drawings made from a run, which the client's tests cover.

Quadratic probing can say "Table is full" with buckets free, as its probes only
reach six of the eleven. The proof expects that.

## Adding a check

Add a harness that includes `SOURCE`, list it in `checks.mjs`, and add at least
one planted bug for it. A run puts each planted bug into a copy of the C and
fails if the check misses it, since a proof with impossible assumptions would
pass on anything.
