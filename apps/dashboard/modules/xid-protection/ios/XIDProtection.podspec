Pod::Spec.new do |s|
  s.name = 'XIDProtection'
  s.version = '1.0.0'
  s.summary = 'X-Center ID trusted device protection'
  s.description = s.summary
  s.license = 'AGPL-3.0-only'
  s.author = 'X-Center'
  s.homepage = 'https://id.xcenter.it'
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.source = { :git => 'https://github.com/Xarber/xcenter-id.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'SWIFT_COMPILATION_MODE' => 'wholemodule' }
end
