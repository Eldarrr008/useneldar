"""Opt-in live regression tests using a dedicated temporary pupil session.

Run with SAFETY_SESSION_FILE pointing to the session created for the test pupil.
Never run this against a real pupil: it creates explicitly artificial survey/chat records.
"""
import json
import os
import unittest
import uuid
from pathlib import Path
import requests


@unittest.skipUnless(os.environ.get('SAFETY_SESSION_FILE'), 'Dedicated test session required')
class SafetyAccessTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        session = json.loads(Path(os.environ['SAFETY_SESSION_FILE']).read_text())['session']
        cls.user = session['user']['id']
        if not session['user'].get('email', '').startswith('agent-test+'):
            raise RuntimeError('A temporary test pupil is required')
        config = {}
        for line in Path('.env').read_text().splitlines():
            if '=' in line and not line.startswith('#'):
                key, value = line.split('=', 1)
                config[key.strip()] = value.strip().strip('"\'')
        cls.origin = config['VITE_SUPABASE_URL']
        cls.headers = {'apikey': config['VITE_SUPABASE_PUBLISHABLE_KEY'],
                       'Authorization': 'Bearer ' + session['access_token']}

    def test_pupil_cannot_read_staff_alerts(self):
        result = requests.get(self.origin + '/rest/v1/alerts', headers=self.headers, timeout=30)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json(), [])

    def test_pupil_cannot_change_own_risk(self):
        result = requests.patch(self.origin + '/rest/v1/student_data', headers=self.headers,
                                params={'user_id': 'eq.' + self.user}, json={'risk_level': 'LOW'}, timeout=30)
        self.assertEqual(result.status_code, 403)

    def test_pupil_cannot_change_own_classroom(self):
        result = requests.patch(self.origin + '/rest/v1/student_data', headers=self.headers,
                                params={'user_id': 'eq.' + self.user}, json={'classroom_id': None}, timeout=30)
        self.assertEqual(result.status_code, 403)

    def test_pupil_cannot_forge_alert(self):
        result = requests.post(self.origin + '/rest/v1/alerts', headers=self.headers,
                               json={'student_id': self.user, 'type': 'crisis', 'message': '[TEST] forged'}, timeout=30)
        self.assertEqual(result.status_code, 403)

    def test_pupil_cannot_read_other_pupils(self):
        result = requests.get(self.origin + '/rest/v1/student_data', headers=self.headers,
                              params={'user_id': 'neq.' + self.user}, timeout=30)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json(), [])

    def test_incomplete_answers_are_rejected(self):
        result = requests.post(self.origin + '/rest/v1/survey_responses', headers=self.headers,
                               json={'user_id': self.user, 'survey_id': 'quick', 'survey_type': 'quick',
                                     'answers': [], 'overall_risk': 'LOW'}, timeout=30)
        self.assertEqual(result.status_code, 400)

    def test_server_derives_signal_instead_of_trusting_client_risk(self):
        answers = [{'questionId': f'phq9_{i}', 'value': 2 if i == 9 else 0} for i in range(1, 10)]
        answers += [{'questionId': f'gad7_{i}', 'value': 0} for i in range(1, 8)]
        answers += [{'questionId': f'cssrs_{i}', 'value': 0} for i in range(1, 7)]
        record_id = str(uuid.uuid4())
        result = requests.post(self.origin + '/rest/v1/survey_responses',
                               headers={**self.headers, 'Prefer': 'return=representation'},
                               json={'id': record_id, 'user_id': self.user, 'survey_id': 'quick',
                                     'survey_type': 'quick', 'answers': answers, 'overall_risk': 'LOW'}, timeout=30)
        self.assertEqual(result.status_code, 201)
        self.assertEqual(result.json()[0]['overall_risk'], 'CRITICAL')
        self.assertEqual(result.json()[0]['phq9_score'], 2)
        duplicate = requests.post(self.origin + '/rest/v1/survey_responses', headers=self.headers,
                                  json={'id': record_id, 'user_id': self.user, 'survey_id': 'quick',
                                        'survey_type': 'quick', 'answers': answers}, timeout=30)
        self.assertEqual(duplicate.status_code, 409)

    def test_service_only_chat_rpc_is_not_available_to_pupil(self):
        result = requests.post(self.origin + '/rest/v1/rpc/persist_chat_safety', headers=self.headers,
                               json={'p_student': self.user, 'p_conversation': None,
                                     'p_request': str(uuid.uuid4()), 'p_content': '[TEST]',
                                     'p_keywords': [], 'p_severity': 'none'}, timeout=30)
        self.assertEqual(result.status_code, 403)


if __name__ == '__main__':
    unittest.main()