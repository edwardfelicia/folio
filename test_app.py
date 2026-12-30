import copy
import unittest

from server import EXAMPLE, render, layout, filename, clean


def fixture():
    p = copy.deepcopy(EXAMPLE)
    return dict(profile=p, selected={r['id']:[b['id'] for b in r['bullets']]
                                   for r in p['roles']}, title='Delivery / Lead',
                demo=True, posting='SAP administration', date='2026-12-30')


class Checks(unittest.TestCase):
    def setUp(self):
        self.job = fixture()
        self.profile = self.job['profile']
        self.selection = self.job['selected']

    def test_order_and_privacy(self):
        self.selection['r1'] = ['r1b2','r1b1']
        out = render(self.job)
        self.assertEqual(len(out['images']),2)
        self.assertLess(out['text'].index('Coordinated supplier'),out['text'].index('Built an inventory'))
        self.assertNotIn('SAP administration',out['text'])
        self.assertNotIn('Replaced manual',out['text'])

    def test_no_approval(self):
        self.job['demo'] = False
        with self.assertRaises(ValueError):
            render(self.job)

    def test_wrong_ids(self):
        for bad in (['r2b1'],['r1b1','r1b1'],['unknown'],[]):
            self.selection['r1'] = bad
            with self.assertRaises(ValueError):
                layout(self.profile,self.selection)

    def test_unapproved(self):
        self.profile['roles'][0]['bullets'][0]['approved'] = False
        with self.assertRaises(ValueError):
            layout(self.profile,self.selection)

    def test_dates(self):
        self.profile['roles'][1]['start'] = '2022'
        with self.assertRaises(ValueError):
            layout(self.profile,self.selection)

    def test_overflow(self):
        for b in self.profile['roles'][0]['bullets']:
            b['text'] = 'additional material ' * 60
        with self.assertRaisesRegex(ValueError,'overflow'):
            layout(self.profile,self.selection)

    def test_forbidden(self):
        for s in ('+63 912 345 6789','a\u2014b'):
            with self.assertRaises(ValueError):
                clean(s)

    def test_filename(self):
        self.job['employer']='Unnamed'
        self.assertEqual(filename(self.job,False),'Candidate_Resume_Delivery_Lead_2026-12-30.pdf')
        self.job['employer']='A/B'
        self.assertIn('A_B_Delivery',filename(self.job,False))
