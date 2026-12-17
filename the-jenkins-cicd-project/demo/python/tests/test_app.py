import unittest

from main import health, index


class AppTest(unittest.TestCase):
    def test_health(self):
        self.assertEqual(health(), {"status": "ok"})

    def test_index(self):
        self.assertIn("Python 3.13", index()["message"])


if __name__ == "__main__":
    unittest.main()
