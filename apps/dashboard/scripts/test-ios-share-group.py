import importlib.util
import plistlib
import tempfile
import unittest

from pathlib import Path

source=Path(__file__).with_name(
    "configure-ios-share-group.py"
)

spec=importlib.util.spec_from_file_location(
    "share_group",source
)

module=importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

GROUP="group.com.xarber.authnjs.dashboard"
KEY="com.apple.security.application-groups"

APP_ID="com.xarber.authnjs.dashboard"
EXT_ID=APP_ID+".share"


class GroupConfigurationTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)

        self.app=Path(self.temp.name)/"Fixture.app"
        self.extension=self.app/"PlugIns/Fixture.appex"

        self.extension.mkdir(parents=True)

        self.main_path=self.app/"Info.plist"
        self.extension_path=self.extension/"Info.plist"

        self.main_path.write_bytes(plistlib.dumps({
            "CFBundleIdentifier":APP_ID,
            "ExpoShareIntoAppGroupId":GROUP
        }))

        self.extension_path.write_bytes(plistlib.dumps({
            "CFBundleIdentifier":EXT_ID,
            "AppGroupId":GROUP,
            "NSExtension":{
                "NSExtensionPointIdentifier":
                "com.apple.share-services"
            }
        }))

        self.profiles={
            self.app:self.profile(APP_ID),
            self.extension:self.profile(EXT_ID)
        }

    def profile(self,bundle_id,group=GROUP,team="TEAM123"):
        return {
            KEY:[group],
            "application-identifier":team+"."+bundle_id,
            "com.apple.developer.team-identifier":team
        }

    def prepare(self,group=GROUP):
        return module.prepare(
            self.app,group,
            lambda path:self.profiles[path]
        )

    def test_matching_profiles(self):
        changes=self.prepare()

        self.assertEqual(len(changes),2)
        self.assertEqual(
            changes[0][1]["ExpoShareIntoAppGroupId"],GROUP
        )
        self.assertEqual(
            changes[1][1]["AppGroupId"],GROUP
        )

    def test_dedicated_group_suffix_can_be_aligned(self):
        group=GROUP+".TEAM123"

        self.profiles[self.app]=self.profile(APP_ID,group)
        self.profiles[self.extension]=self.profile(EXT_ID,group)

        changes=self.prepare(group)

        # Preparation is read-only.
        self.assertEqual(
            plistlib.loads(self.main_path.read_bytes())[
                "ExpoShareIntoAppGroupId"
            ],GROUP
        )

        for path,data in changes:
            module.write_plist(path,data)

        self.assertEqual(
            plistlib.loads(self.main_path.read_bytes())[
                "ExpoShareIntoAppGroupId"
            ],group
        )

        self.assertEqual(
            plistlib.loads(self.extension_path.read_bytes())[
                "AppGroupId"
            ],group
        )

    def test_missing_extension_entitlement(self):
        self.profiles[self.extension][KEY]=[]

        before=self.main_path.read_bytes()

        with self.assertRaises(ValueError):
            self.prepare()

        self.assertEqual(self.main_path.read_bytes(),before)

    def test_wildcard_group_is_not_accepted(self):
        self.profiles[self.extension][KEY]=["group.*"]

        with self.assertRaises(ValueError):
            self.prepare()

    def test_generic_sideload_group_is_rejected(self):
        with self.assertRaises(ValueError):
            self.prepare("group.com.SideStore.SideStore")

    def test_different_signing_teams(self):
        self.profiles[self.extension]=self.profile(
            EXT_ID,team="OTHERTEAM"
        )

        with self.assertRaises(ValueError):
            self.prepare()

    def test_wrong_extension_identity(self):
        self.profiles[self.extension]=self.profile(
            APP_ID+".other"
        )

        with self.assertRaises(ValueError):
            self.prepare()

    def test_missing_share_extension(self):
        self.extension_path.unlink()

        with self.assertRaises(ValueError):
            self.prepare()


    def auto_group(self):
        return module.select_provisioned_group(
            self.app,
            lambda path:self.profiles[path]
        )

    def test_auto_discover_team_suffixed_group(self):
        group=GROUP+".TEAM123"

        self.profiles[self.app]=self.profile(
            APP_ID,group
        )

        self.profiles[self.extension]=self.profile(
            EXT_ID,group
        )

        self.assertEqual(self.auto_group(),group)

    def test_auto_discover_refuses_generic_group(self):
        for profile in self.profiles.values():
            profile[KEY]=[
                "group.com.SideStore.SideStore"
            ]

        with self.assertRaises(ValueError):
            self.auto_group()

    def test_auto_discover_refuses_disjoint_groups(self):
        self.profiles[self.extension][KEY]=[
            GROUP+".OTHER"
        ]

        with self.assertRaises(ValueError):
            self.auto_group()

    def test_auto_discover_preserves_valid_configured_group(self):
        for profile in self.profiles.values():
            profile[KEY]=[
                GROUP,GROUP+".TEAM123"
            ]

        self.assertEqual(self.auto_group(),GROUP)

    def test_auto_discover_refuses_ambiguous_groups(self):
        for profile in self.profiles.values():
            profile[KEY]=[
                GROUP+".FIRST",
                GROUP+".SECOND"
            ]

        with self.assertRaises(ValueError):
            self.auto_group()

    def test_auto_discover_refuses_different_teams(self):
        self.profiles[self.extension]=self.profile(
            EXT_ID,team="OTHERTEAM"
        )

        with self.assertRaises(ValueError):
            self.auto_group()


if __name__=="__main__":
    unittest.main(verbosity=2)
