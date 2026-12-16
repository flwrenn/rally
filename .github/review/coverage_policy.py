"""Only verified, contiguous review ranges can connect the PR base to its head."""

from collections import defaultdict


REPO = "flwrenn/rally"
EXCLUDED = frozenset({"pnpm-lock.yaml"})


def coverage(merge_base, commits, reviews, files, verified_skip):
    chain = [merge_base, *commits]
    rank = {sha: i for i, sha in enumerate(chain)}
    if not commits or len(rank) != len(chain):
        raise ValueError("invalid review history")

    edges = defaultdict(list)
    for review in reviews:
        if review.start in rank and rank[review.start] < rank.get(review.end, -1):
            edges[review.start].append(review)

    reached = {merge_base}
    head = commits[-1]
    anchor = merge_base
    for sha in chain:
        if sha not in reached:
            if sha not in edges and sha != head:
                continue
            delta = files(anchor, sha)
            if not delta or not delta <= EXCLUDED or not verified_skip(sha):
                continue
            if sha == head:
                return "excluded"
        anchor = sha
        for review in edges[sha]:
            required = files(sha, review.end)
            if required and review.covers(required):
                reached.add(review.end)
    return "covered" if head in reached else "incomplete"
