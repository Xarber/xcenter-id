# SPDX-License-Identifier: AGPL-3.0-only
from subprocess import CompletedProcess, TimeoutExpired
from unittest import TestCase, main
from unittest.mock import Mock

from workflow_jobs import PAGE_SIZE, fetch, history


class ActionsHistory(TestCase):
    def pages(self):
        rows = [dict(id=i, run_id=99) for i in range(1, 113)]
        return [dict(total_count=len(rows), jobs=rows[i:i+PAGE_SIZE])
                for i in range(0, len(rows), PAGE_SIZE)]

    def test_paginated_all_attempts(self):
        request = Mock(side_effect=self.pages())
        result = history('Example/Release-test', '99', request)
        self.assertEqual(len(result['jobs']), 112)
        self.assertEqual(request.call_count, 5)
        for page, call in enumerate(request.call_args_list, start=1):
            self.assertEqual(call.args[0],
                             f'repos/Example/Release-test/actions/runs/99/jobs?filter=all&per_page=25&page={page}')

    def test_reject_partial_unrelated_or_repeated_history(self):
        for fault in ('duplicate', 'missing', 'changed', 'invalid', 'other'):
            pages = self.pages()
            if fault == 'duplicate':
                pages[1]['jobs'][0]['id'] = pages[0]['jobs'][0]['id']
            if fault == 'missing':
                pages[-1]['jobs'].pop()
            if fault == 'changed':
                pages[2]['total_count'] += 1
            if fault == 'invalid':
                pages[0]['total_count'] = True
            if fault == 'other':
                pages[-1]['jobs'][0]['run_id'] = 9999
            with self.subTest(fault=fault), self.assertRaises(ValueError):
                history('Example/App', '99', Mock(side_effect=pages))

    def test_reject_untrusted_paths(self):
        request = Mock()
        for repo, run in (('../test/owner', '99'), ('Example/App', '99?x=5'), ('example/app', '0')):
            with self.assertRaises(ValueError):
                history(repo, run, request)
        request.assert_not_called()

    def test_retry_502_and_timeout(self):
        pause = Mock()
        answers = Mock(side_effect=[
            CompletedProcess([], 1, b'partial', b'gh: Server Error (HTTP 502)'),
            TimeoutExpired(['gh'], 30),
            CompletedProcess([], 0, b'{"ok":true}', b''),
        ])
        self.assertEqual(fetch('path', answers, pause), {'ok': True})
        self.assertEqual([call.args[0] for call in pause.call_args_list], [1, 3])
        self.assertEqual(answers.call_args.args[0], ['gh', 'api', 'path'])

    def test_no_retry_of_denials_and_bounded_retry_of_503(self):
        for status, expected in ((401, 1), (403, 1), (503, 3)):
            answers = Mock(return_value=CompletedProcess([], 1, b'', f'sensitive (HTTP {status})'.encode()))
            with self.assertRaises(RuntimeError) as raised:
                fetch('path', answers, Mock())
            self.assertNotIn('sensitive', str(raised.exception))
            self.assertEqual(answers.call_count, expected)


if __name__ == '__main__':
    main()
